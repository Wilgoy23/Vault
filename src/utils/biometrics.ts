import { invoke } from "@tauri-apps/api/core";
import { getPlatform } from "./platform";

export type BioStatus = { kind: number; expiry: number };
export const labelFor = (kind: number) => kind === 1 ? "Face ID" : kind === 2 ? "Touch ID" : "Biometrics";
export const autoKey = (id: string) => "vault.biometric.auto." + id;
export const daysKey = (id: string) => "vault.biometric.days." + id;

export async function biometricStatus(id: string) {
  return (await getPlatform()) === "ios" ? invoke<BioStatus>("bio_status", { id }) : null;
}

export function canPrompt(status: BioStatus | null, now: number) {
  return !!status && (status.kind === 1 || status.kind === 2) && status.expiry * 1000 > now;
}

export function shouldPrompt(status: BioStatus | null, now: number, automatic: boolean,
  visible: boolean, attempted: boolean, editing: boolean) {
  return automatic && visible && !attempted && !editing && canPrompt(status, now);
}

export const biometricUnlock = (id: string) => invoke<void>("bio_unlock", { id });
export const configureBiometrics = (id: string, days: number) =>
  invoke<void>("bio_configure", { id, days });
