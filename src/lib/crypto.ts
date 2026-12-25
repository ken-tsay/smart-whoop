import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { prisma } from "./prisma";

const KEY_NAME = "token_encryption_key";

async function getEncryptionKey(): Promise<Buffer> {
  const existing = await prisma.appConfig.findUnique({ where: { key: KEY_NAME } });
  if (existing?.value) {
    return Buffer.from(existing.value, "hex");
  }

  const key = randomBytes(32);
  await prisma.appConfig.upsert({
    where: { key: KEY_NAME },
    create: { key: KEY_NAME, value: key.toString("hex") },
    update: {},
  });

  const stored = await prisma.appConfig.findUnique({ where: { key: KEY_NAME } });
  return Buffer.from(stored?.value ?? key.toString("hex"), "hex");
}

export async function encryptSecret(plain: string): Promise<string> {
  const key = await getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export async function decryptSecret(payload: string): Promise<string> {
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Stored token is malformed");
  }
  const key = await getEncryptionKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
