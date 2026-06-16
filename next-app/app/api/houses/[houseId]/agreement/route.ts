import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const MAX_PDF_BYTES = 8 * 1024 * 1024;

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
    canDelete: deleteOwnerId === userId,
  };
}

export async function GET(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const agreement = await prisma.houseAgreement.findUnique({ where: { houseId: params.houseId } });
    const viewPdf = new URL(request.url).searchParams.get("view") === "1";
    if (viewPdf) {
      if (!agreement) throw new Error("PDF not found");
      const data = Buffer.from(agreement.data);
      return new Response(data, {
        headers: {
          "Content-Type": agreement.mimeType,
          "Content-Disposition": `inline; filename="${agreement.fileName.replace(/"/g, "")}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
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
