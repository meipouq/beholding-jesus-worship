export async function profilePhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error('Choose a JPEG, PNG or WebP photo up to 10 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const size = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(240, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    ctx.drawImage(
      img,
      (img.naturalWidth - size) / 2,
      (img.naturalHeight - size) / 2,
      size,
      size,
      0,
      0,
      canvas.width,
      canvas.height
    );
    for (const quality of [0.86, 0.72, 0.54, 0.36]) {
      const avatar = canvas.toDataURL('image/jpeg', quality);
      if (avatar.length <= 50000) return avatar;
    }
    throw new Error();
  } catch {
    throw new Error('This photo could not be processed. Choose another image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
