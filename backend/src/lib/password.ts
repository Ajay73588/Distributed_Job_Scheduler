import bcrypt from "bcryptjs";
import { getEnv } from "../config/env.js";

export async function hashPassword(plaintext: string): Promise<string> {
  const { BCRYPT_SALT_ROUNDS } = getEnv();
  return bcrypt.hash(plaintext, BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(plaintext: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plaintext, hash);
}
