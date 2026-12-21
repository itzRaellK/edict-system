#!/bin/bash
# The key comes from the Vault: the API writes it to this private volume when it starts (src/editor.ts).
until [ -s /run/edict/jwt ]; do sleep 1; done
# The server prefers a compressed copy made at the first start, which would hide later changes of the page.
rm -f /var/www/onlyoffice/documentserver/web-apps/apps/api/documents/edict.html.gz
JWT_SECRET="$(cat /run/edict/jwt)"
export JWT_SECRET
exec /app/ds/run-document-server.sh
