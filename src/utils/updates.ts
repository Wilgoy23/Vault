const day = 24 * 60 * 60 * 1000;

export function updateDue(last: number, now: number) {
  return !Number.isFinite(last) || last <= 0 || last > now || now - last >= day;
}

export function progressText(bytes: number, total?: number) {
  return total && total > 0 ? Math.min(100, Math.floor(100 * bytes / total)) + "%"
    : (bytes / 1048576).toFixed(1) + " MB";
}
