import type pg from 'pg';

const settingsPermission = {
  code: 'settings.manage',
  name: 'Settings · manage',
  description: 'Open and manage Settings and its tabs.',
};

export async function syncPermissionCatalog(database: Pick<pg.Pool, 'query'>) {
  const { code, name, description } = settingsPermission;
  await database.query(`
    INSERT INTO users.permissions AS permission (code, name, description)
    VALUES ($1, $2, $3)
    ON CONFLICT (code) DO UPDATE
      SET name = EXCLUDED.name, description = EXCLUDED.description, status = 'active'
    WHERE (permission.name, permission.description, permission.status)
      IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.description, 'active')
  `, [code, name, description]);
}
