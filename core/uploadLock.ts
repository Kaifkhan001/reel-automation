let isUploading = false;

export function acquireLock(): boolean {
  if (isUploading) return false;
  isUploading = true;
  return true;
}

export function releaseLock() {
  isUploading = false;
}