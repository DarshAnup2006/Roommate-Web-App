import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { inflateSync } from "zlib";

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

function decodePdfString(value: string) {
  return value
    .replace(/\\([nrtbf()\\])/g, (_match, escape) => {
      const escapes: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
      return escapes[escape] || escape;
    })
    .replace(/\\([0-7]{1,3})/g, (_match, octal) => String.fromCharCode(parseInt(octal, 8)));
}

function decodePdfHex(value: string) {
  const clean = value.replace(/\s/g, "");
  let text = "";
  for (let index = 0; index < clean.length - 1; index += 2) {
    const code = parseInt(clean.slice(index, index + 2), 16);
    if (Number.isFinite(code) && code > 0) text += String.fromCharCode(code);
  }
  return text;
}

function extractPdfText(data: Buffer) {
  const pdf = data.toString("latin1");
  const chunks: string[] = [];
  const streamRegex = /<<(?:.|\r|\n)*?>>\s*stream\r?\n?([\s\S]*?)\r?\n?endstream/g;
  let streamMatch: RegExpExecArray | null;

  while ((streamMatch = streamRegex.exec(pdf))) {
    const dictionary = streamMatch[0].slice(0, streamMatch[0].indexOf("stream"));
    let streamData = Buffer.from(streamMatch[1], "latin1");
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        streamData = inflateSync(streamData);
      } catch {
        continue;
      }
    }

    const streamText = streamData.toString("latin1");
    const textBlocks = streamText.match(/BT[\s\S]*?ET/g) || [];
    for (const block of textBlocks) {
      const lines: string[] = [];
      const tokenRegex = /\((?:\\.|[^\\)])*\)|<([0-9A-Fa-f\s]+)>|T\*|['"]/g;
      let currentLine = "";
      let tokenMatch: RegExpExecArray | null;

      while ((tokenMatch = tokenRegex.exec(block))) {
        const token = tokenMatch[0];
        if (token === "T*" || token === "'" || token === "\"") {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = "";
          continue;
        }
        if (token.startsWith("(")) {
          currentLine += decodePdfString(token.slice(1, -1));
          continue;
        }
        if (token.startsWith("<") && token.endsWith(">")) {
          currentLine += decodePdfHex(token.slice(1, -1));
        }
      }

      if (currentLine.trim()) lines.push(currentLine.trim());
      if (lines.length) chunks.push(lines.join("\n"));
    }
  }

  const text = chunks
    .join("\n\n")
    .replace(/[^\S\r\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .toUpperCase();

  return text || "TEXT COULD NOT BE EXTRACTED FROM THIS PDF. THE FILE MAY BE SCANNED OR IMAGE-BASED.";
}

async function agreementResponse(
  agreement: { fileName: string; mimeType: string; data: Uint8Array | Buffer; text?: string | null; uploaderId?: string | null; houseId: string },
  userId: string,
) {
  const data = Buffer.from(agreement.data);
  const deleteOwnerId = await getAgreementDeleteOwner(agreement.houseId, agreement.uploaderId);
  return {
    fileName: agreement.fileName,
    mimeType: agreement.mimeType,
    text: agreement.text || extractPdfText(data),
    canDelete: deleteOwnerId === userId,
  };
}

export async function GET(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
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
    const text = extractPdfText(data);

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
