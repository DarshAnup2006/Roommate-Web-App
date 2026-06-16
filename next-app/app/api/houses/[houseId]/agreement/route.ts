import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import pdfParse from "pdf-parse/lib/pdf-parse";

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

const UNREADABLE_PDF_TEXT = "TEXT COULD NOT BE EXTRACTED FROM THIS PDF. THE FILE MAY BE SCANNED OR IMAGE-BASED.";

function normalizeAgreementText(value: string) {
  const lines = value
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[^\S\r\n]+/g, " ").trim())
    .filter(Boolean);

  return lines
    .join("\n")
    .replace(/\n(?=\d+\.\s)/g, "\n\n")
    .replace(/\n(?=[A-Z][A-Z\s]{8,}:?$)/g, "\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .toUpperCase();
}

function hasReadableAgreementText(value?: string | null) {
  if (!value || value === UNREADABLE_PDF_TEXT) return false;
  const readableChars = value.match(/[A-Z0-9\s.,;:'"()/$%&!?-]/gi)?.length || 0;
  const letterChars = value.match(/[A-Z]/gi)?.length || 0;
  return letterChars >= 20 && readableChars / value.length > 0.75;
}

async function extractPdfText(data: Buffer) {
  try {
    const result = await pdfParse(data);
    const text = normalizeAgreementText(result.text || "");
    return hasReadableAgreementText(text) ? text : UNREADABLE_PDF_TEXT;
  } catch {
    return UNREADABLE_PDF_TEXT;
  }
}

async function agreementResponse(
  agreement: { fileName: string; mimeType: string; data: Uint8Array | Buffer; text?: string | null; uploaderId?: string | null; houseId: string },
  userId: string,
) {
  const data = Buffer.from(agreement.data);
  const deleteOwnerId = await getAgreementDeleteOwner(agreement.houseId, agreement.uploaderId);
  const text = hasReadableAgreementText(agreement.text) ? agreement.text : await extractPdfText(data);
  return {
    fileName: agreement.fileName,
    mimeType: agreement.mimeType,
    text,
    canDelete: deleteOwnerId === userId,
  };
}

export async function GET(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const agreement = await prisma.houseAgreement.findUnique({ where: { houseId: params.houseId } });
    if (!agreement) return ok(null);
    if (!hasReadableAgreementText(agreement.text)) {
      const text = await extractPdfText(Buffer.from(agreement.data));
      const updatedAgreement = await prisma.houseAgreement.update({
        where: { houseId: params.houseId },
        data: { text },
      });
      return ok(await agreementResponse(updatedAgreement, user.id));
    }
    return ok(await agreementResponse(agreement, user.id));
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
    const text = await extractPdfText(data);

    const agreement = await prisma.houseAgreement.upsert({
      where: { houseId: params.houseId },
      update: { fileName, mimeType, data, text, uploaderId: user.id },
      create: { houseId: params.houseId, fileName, mimeType, data, text, uploaderId: user.id },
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
