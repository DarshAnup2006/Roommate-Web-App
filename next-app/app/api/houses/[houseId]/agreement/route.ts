import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { createHmac, timingSafeEqual } from "crypto";

const MAX_PDF_BYTES = 8 * 1024 * 1024;
const PDF_VIEW_TOKEN_TTL_MS = 1000 * 60 * 60;

type PdfViewTokenPayload = {
  userId: string;
  houseId: string;
  exp: number;
};

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 24) throw new Error("SESSION_SECRET must be at least 24 characters");
  return value;
}

function base64url(input: string | Buffer) {
  return Buffer.from(input).toString("base64url");
}

// The "pdf-view:" prefix keeps these signatures different from login session
// signatures, so a PDF link can never be used as a login.
function sign(payload: string) {
  return createHmac("sha256", secret()).update(`pdf-view:${payload}`).digest("base64url");
}

function createPdfViewToken(userId: string, houseId: string) {
  const payload: PdfViewTokenPayload = {
    userId,
    houseId,
    exp: Date.now() + PDF_VIEW_TOKEN_TTL_MS,
  };
  const encoded = base64url(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
}

function readPdfViewToken(token?: string | null) {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = sign(encoded);
  if (signature.length !== expected.length) return null;
  const valid = timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!valid) return null;
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as PdfViewTokenPayload;
  if (payload.exp < Date.now()) return null;
  return payload;
}

// Headers only allow basic characters, so the full name is sent in encoded form
// with a plain fallback for older browsers.
function inlineDisposition(fileName: string) {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

async function ensureMember(userId: string, houseId: string) {
  const member = await prisma.houseMember.findUnique({ where: { userId_houseId: { userId, houseId } } });
  if (!member) throw new Error("House not found");
}

async function getAgreementDeleteOwner(houseId: string, uploaderId?: string | null) {
  if (uploaderId) {
    const uploaderMember = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: uploaderId, houseId } },
    });
    if (uploaderMember?.status === "ACTIVE") return uploaderMember.userId;
  }

  const house = await prisma.house.findUnique({
    where: { id: houseId },
    include: { members: { where: { status: "ACTIVE" }, include: { user: true } } },
  });
  if (!house) throw new Error("House not found");

  const sortedMembers = [...house.members].sort((first, second) => {
    const rank = (member: (typeof house.members)[number]) =>
      member.userId === house.creatorId ? 0 : member.role === "ADMIN" ? 1 : 2;
    const rankDiff = rank(first) - rank(second);
    if (rankDiff !== 0) return rankDiff;
    const nameDiff = first.user.name.localeCompare(second.user.name);
    if (nameDiff !== 0) return nameDiff;
    return first.createdAt.getTime() - second.createdAt.getTime();
  });

  return sortedMembers[0]?.userId || null;
}

async function agreementResponse(
  agreement: { fileName: string; mimeType: string; data: Uint8Array | Buffer; uploaderId?: string | null; houseId: string },
  userId: string,
) {
  const data = Buffer.from(agreement.data);
  const deleteOwnerId = await getAgreementDeleteOwner(agreement.houseId, agreement.uploaderId);
  return {
    fileName: agreement.fileName,
    mimeType: agreement.mimeType,
    dataUrl: `data:${agreement.mimeType};base64,${data.toString("base64")}`,
    viewUrl: `/api/houses/${agreement.houseId}/agreement?view=1&token=${createPdfViewToken(userId, agreement.houseId)}`,
    canDelete: deleteOwnerId === userId,
  };
}

export async function GET(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const url = new URL(request.url);
    const viewPdf = url.searchParams.get("view") === "1";
    if (viewPdf) {
      const tokenPayload = readPdfViewToken(url.searchParams.get("token"));
      let viewerUserId = tokenPayload?.houseId === params.houseId ? tokenPayload.userId : null;
      if (!viewerUserId) {
        const user = await getCurrentUser();
        viewerUserId = user.id;
      }
      await ensureMember(viewerUserId, params.houseId);
      const agreement = await prisma.houseAgreement.findUnique({ where: { houseId: params.houseId } });
      if (!agreement) throw new Error("PDF not found");
      const data = Buffer.from(agreement.data);
      return new Response(data, {
        headers: {
          "Content-Type": agreement.mimeType,
          "Content-Disposition": inlineDisposition(agreement.fileName),
          "Cache-Control": "private, no-store",
        },
      });
    }
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const agreement = await prisma.houseAgreement.findUnique({ where: { houseId: params.houseId } });
    return ok(agreement ? await agreementResponse(agreement, user.id) : null);
  });
}

export async function POST(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const body = await request.json();
    const fileName = String(body.fileName || "").trim();
    const mimeType = String(body.mimeType || "application/pdf").trim();
    const base64 = String(body.data || "");
    if (!fileName || !base64) throw new Error("PDF file is required");
    if (mimeType !== "application/pdf") throw new Error("Only PDF files can be uploaded");

    const data = Buffer.from(base64, "base64");
    if (!data.length) throw new Error("PDF file is required");
    if (data.length > MAX_PDF_BYTES) throw new Error("PDF must be 8 MB or smaller");

    const agreement = await prisma.houseAgreement.upsert({
      where: { houseId: params.houseId },
      update: { fileName, mimeType, data, uploaderId: user.id },
      create: { houseId: params.houseId, fileName, mimeType, data, uploaderId: user.id },
    });
    return ok(await agreementResponse(agreement, user.id));
  });
}

export async function DELETE(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const agreement = await prisma.houseAgreement.findUnique({ where: { houseId: params.houseId } });
    if (!agreement) return ok({ deleted: true });

    const deleteOwnerId = await getAgreementDeleteOwner(params.houseId, agreement.uploaderId);
    if (deleteOwnerId !== user.id) throw new Error("Only the PDF uploader can delete this PDF");

    await prisma.houseAgreement.delete({ where: { houseId: params.houseId } });
    return ok({ deleted: true });
  });
}
