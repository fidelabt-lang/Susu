export type WorkspaceRole = 'owner' | 'admin' | 'treasurer' | 'member' | 'auditor';

export type Permission =
  | 'workspace:configure'
  | 'group:manage'
  | 'member:manage'
  | 'contribution:verify'
  | 'draw:conduct'
  | 'payout:disburse'
  | 'refund:process'
  | 'audit:read'
  | 'export:csv'
  | 'ops:backup'
  | 'member:self';

const ROLE_PERMISSIONS: Record<WorkspaceRole, ReadonlyArray<Permission>> = {
  owner: [
    'workspace:configure',
    'group:manage',
    'member:manage',
    'contribution:verify',
    'draw:conduct',
    'payout:disburse',
    'refund:process',
    'audit:read',
    'export:csv',
    'ops:backup',
    'member:self',
  ],
  admin: [
    'group:manage',
    'member:manage',
    'contribution:verify',
    'draw:conduct',
    'payout:disburse',
    'refund:process',
    'audit:read',
    'export:csv',
    'ops:backup',
    'member:self',
  ],
  treasurer: [
    'contribution:verify',
    'payout:disburse',
    'refund:process',
    'audit:read',
    'export:csv',
    'member:self',
  ],
  auditor: ['audit:read', 'export:csv', 'ops:backup'],
  member: ['member:self'],
};

export function hasPermission(role: string | undefined, permission: Permission): boolean {
  if (!role || !(role in ROLE_PERMISSIONS)) {
    return false;
  }
  return ROLE_PERMISSIONS[role as WorkspaceRole].includes(permission);
}

export function isStaffRole(role: string | undefined): boolean {
  return role === 'owner' || role === 'admin' || role === 'treasurer' || role === 'auditor';
}
