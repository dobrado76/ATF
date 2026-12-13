export type BlogAccessEmployee = {
  status?: string;
  allowedCapabilities?: string[];
  allowedBlogIds?: string[];
};

export function decideBlogAccess(
  employee: BlogAccessEmployee | null | undefined,
  blogId: string,
): { ok: true } | { ok: false; message: string } {
  if (!employee || employee.status === 'disabled' || employee.status === 'paused') {
    return { ok: false, message: 'This employee cannot use blogs.' };
  }
  if (!(employee.allowedCapabilities ?? []).includes('blogs')) {
    return { ok: false, message: 'This employee does not have the blogs capability.' };
  }
  if (!(employee.allowedBlogIds ?? []).includes(blogId)) {
    return { ok: false, message: 'This employee is not allowed to use that blog.' };
  }
  return { ok: true };
}
