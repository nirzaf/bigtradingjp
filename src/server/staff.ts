import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { staffSession } from './auth.server';

export const getStaff = createServerFn().handler(async () => {
  const member = await staffSession(getRequest().headers);
  return member ? { id: member.user.id, name: member.user.name, role: member.user.role } : null;
});
