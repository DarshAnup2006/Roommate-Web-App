/**
 * UNIT TESTS: GRAY BOX: /api/houses/[houseId]/agreement (housing agreement PDF)
 * -----------------------------------------------------------------------------
 * Rules being checked:
 *  - Only house members can view, upload or delete.
 *  - Uploads must be PDFs (by declared type), not empty, and at most 8 MB.
 *  - The upload response includes a signed "viewUrl" that opens the PDF
 *    without the login cookie (for opening in a new tab); a tampered token
 *    doesn't work.
 *  - Only the uploader can delete the PDF (or, if the uploader has left, the
 *    most senior remaining member).
 * The database is a fake that the tests program.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeAgreement, fakeHouse, fakeMember, fakeUser } from "../../helpers/factories";
import { makeRequest, readJson } from "../../helpers/http";

vi.mock("@/lib/auth", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/auth")>()), getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { DELETE, GET, POST } from "@/app/api/houses/[houseId]/agreement/route";
import { createSessionToken, getCurrentUser, readSessionToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;
const params = { params: { houseId: "house-1" } };
const pdfBase64 = Buffer.from("%PDF-1.4\n%%EOF").toString("base64");

const upload = (payload: unknown) =>
  POST(makeRequest("/api/houses/house-1/agreement", { method: "POST", body: payload }), params).then(readJson);

beforeEach(() => {
  resetPrismaMock(db);
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(fakeUser({ id: "user-1" }));
  db.houseMember.findUnique.mockResolvedValue(fakeMember({ userId: "user-1", status: "ACTIVE" }));
  db.houseAgreement.upsert.mockImplementation(async ({ create }: any) => fakeAgreement(create));
});

describe("POST (upload)", () => {
  // Uploading with no file data is rejected.
  it("rejects a missing file", async () => {
    expect((await upload({ fileName: "lease.pdf", data: "" })).body.error).toBe("PDF file is required");
  });

  // Files that aren't PDFs (e.g. a .docx) are rejected.
  it("rejects a non-PDF mime type", async () => {
    expect((await upload({ fileName: "lease.docx", mimeType: "application/msword", data: pdfBase64 })).body.error).toBe("Only PDF files can be uploaded");
  });

  // Files larger than 8 MB are rejected.
  it("rejects files larger than 8 MB", async () => {
    const big = Buffer.alloc(8 * 1024 * 1024 + 1).toString("base64");
    expect((await upload({ fileName: "big.pdf", data: big })).body.error).toBe("PDF must be 8 MB or smaller");
  });

  // Non-members can't upload.
  it("rejects a non-member", async () => {
    db.houseMember.findUnique.mockResolvedValue(null);
    expect((await upload({ fileName: "lease.pdf", data: pdfBase64 })).body.error).toBe("House not found");
  });

  // Success: the PDF is saved with the uploader recorded, and the response
  // has a data URL, a signed view URL and canDelete = true for the uploader.
  it("stores the PDF and returns view details", async () => {
    const result = await upload({ fileName: "lease.pdf", data: pdfBase64 });
    expect(result.status).toBe(200);
    expect(db.houseAgreement.upsert.mock.calls[0][0].create).toMatchObject({ houseId: "house-1", fileName: "lease.pdf", uploaderId: "user-1" });
    expect(result.body.dataUrl).toBe(`data:application/pdf;base64,${pdfBase64}`);
    expect(result.body.viewUrl).toMatch(/^\/api\/houses\/house-1\/agreement\?view=1&token=.+\..+$/);
    expect(result.body.canDelete).toBe(true);
  });
});

describe("GET ?view=1 (open PDF in browser)", () => {
  // The signed token from viewUrl opens the PDF without the login cookie.
  it("streams the PDF using only the signed view token", async () => {
    const { body } = await upload({ fileName: "lease.pdf", data: pdfBase64 });
    db.houseAgreement.findUnique.mockResolvedValue(fakeAgreement({ data: Buffer.from("%PDF-1.4\n%%EOF") }));
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("Unauthorized")); // no login cookie

    const response = await GET(makeRequest(body.viewUrl), params);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("%PDF-1.4\n%%EOF");
  });

  // SECURITY: the token in a PDF link must never work as a login cookie, and
  // a login token must never work as a PDF link.
  it("keeps PDF link tokens and login tokens separate", async () => {
    const { body } = await upload({ fileName: "lease.pdf", data: pdfBase64 });
    const viewToken = new URL(body.viewUrl, "http://localhost").searchParams.get("token")!;
    expect(readSessionToken(viewToken)).toBeNull();

    vi.mocked(getCurrentUser).mockRejectedValue(new Error("Unauthorized"));
    const loginToken = createSessionToken({ id: "user-1", email: "a@b.c" });
    expect((await GET(makeRequest(`/x?view=1&token=${loginToken}`), params)).status).toBe(401);
  });

  // PDFs open whatever characters are in the file name, and the full name is kept.
  it.each(["契約.pdf", "lease – final.pdf", "a\nb.pdf", 'my "lease" (1).pdf', "🏠.pdf"])("opens a PDF named %j", async (fileName) => {
    db.houseAgreement.findUnique.mockResolvedValue(fakeAgreement({ fileName }));
    const response = await GET(makeRequest("/x?view=1"), params);
    expect(response.status).toBe(200);
    const encoded = response.headers.get("content-disposition")!.split("filename*=UTF-8''")[1];
    expect(decodeURIComponent(encoded)).toBe(fileName);
  });

  // A tampered token doesn't open the PDF. The route then falls back to the
  // login cookie, and without one the response is 401.
  it("rejects a tampered token when there is no login cookie", async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("Unauthorized"));
    const response = await GET(makeRequest("/api/houses/house-1/agreement?view=1&token=abc.def"), params);
    expect(response.status).toBe(401);
  });
});

describe("DELETE", () => {
  // Someone other than the uploader can't delete the PDF.
  it("refuses deletion by someone other than the uploader", async () => {
    db.houseAgreement.findUnique.mockResolvedValue(fakeAgreement({ uploaderId: "user-2" }));
    db.houseMember.findUnique.mockImplementation(async ({ where }: any) => fakeMember({ userId: where.userId_houseId.userId, status: "ACTIVE" }));
    expect((await readJson(await DELETE(makeRequest("/x", { method: "DELETE" }), params))).body.error).toBe("Only the PDF uploader can delete this PDF");
  });

  // The uploader can delete it.
  it("lets the uploader delete it", async () => {
    db.houseAgreement.findUnique.mockResolvedValue(fakeAgreement({ uploaderId: "user-1" }));
    expect((await readJson(await DELETE(makeRequest("/x", { method: "DELETE" }), params))).body).toEqual({ deleted: true });
    expect(db.houseAgreement.delete).toHaveBeenCalledWith({ where: { houseId: "house-1" } });
  });

  // If the uploader has left the house, delete rights pass to the creator.
  it("passes delete rights to the creator when the uploader has left", async () => {
    db.houseAgreement.findUnique.mockResolvedValue(fakeAgreement({ uploaderId: "gone-user" }));
    db.houseMember.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId_houseId.userId === "gone-user" ? null : fakeMember({ userId: "user-1" }),
    );
    db.house.findUnique.mockResolvedValue({
      ...fakeHouse({ creatorId: "user-1" }),
      members: [
        { ...fakeMember({ userId: "user-3" }), user: fakeUser({ id: "user-3", name: "Aaron" }) },
        { ...fakeMember({ userId: "user-1" }), user: fakeUser({ id: "user-1", name: "Zed" }) },
      ],
    });
    expect((await readJson(await DELETE(makeRequest("/x", { method: "DELETE" }), params))).body).toEqual({ deleted: true });
  });

  // Deleting when there's no PDF just succeeds (nothing to do).
  it("succeeds when there is no PDF", async () => {
    db.houseAgreement.findUnique.mockResolvedValue(null);
    expect((await readJson(await DELETE(makeRequest("/x", { method: "DELETE" }), params))).body).toEqual({ deleted: true });
  });
});
