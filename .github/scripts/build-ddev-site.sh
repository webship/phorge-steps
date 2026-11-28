#!/usr/bin/env bash
# Build the test site of this pack in a DDEV project: Phorge from its code at the commits this file pins (fetched from
# github.com/phorgeit and checked), on DDEV's php stack (Apache and PHP 8.3) and the project's own MariaDB 11.4, with
# the settings Phorge's setup checks ask for, its storage made with its own bin/storage upgrade, and its daemons (phd)
# running beside the web server. Then the username and password provider (sign-up off), an administrator of this site
# (its password made for this site, never printed), the providers locked, the project Webship site with its workboard
# (Backlog, In Progress, Done), the accounts of the suite (owner and member in the project, reader and stranger outside
# it), the tag Documentation and the sample content the features read (four tasks at points of their work, one only the
# members see, with an assignee, subscribers and comments). It is what CI runs; on a machine with Docker, DDEV and
# 1 GB of free memory it makes the same site.
#
#   SITE_DIR=<folder>        where the project goes (default: ../phorge-site beside the pack)
#   COUNTS_ONLY=1            build nothing: print what the site holds, one count a line (a run must leave them)
#   TIDY_ONLY=1              build nothing: destroy what a run left (its "Webship test …" tasks, which the suite closes
#                            and renames after each scenario since Phorge destroys nothing through its API, and the
#                            projects a test made), with Phorge's own destruction
#
# The site answers at https://phorgesteps.ddev.site, the address cucumber.js opens by default. The site script
# (site/phorge-site.php) and the daemons' task (site/phorge-phd.sh) are the ones of the Webship Workspace's Phorge
# plugin: the script runs in the web container, on Phorge's own classes, and what it reads (the accounts, their
# passwords) comes on its input.
set -euo pipefail

PACK="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-${PACK}/../phorge-site}"
NAME=phorgesteps
# Phorge 2026.27 with its stable fixes: the commits of phorge and arcanist, from Phorge's own repositories.
RELEASE=2026.27
PHORGE_COMMIT=d26d0cac53a210adcf4221afc408788b085875af
ARCANIST_COMMIT=34b8b54e0a01a2622acea78b0b9ca82b45141f98
REPOSITORIES=https://github.com/phorgeit
PASSWORD='dD.123123ddd'

# The site script, in the web container, on Phorge's own classes; its input reaches it.
site() {
  docker exec -i "ddev-${NAME}-web" bash -c "cd /var/www/html/phorge && PHORGE_ROOT=/var/www/html/phorge php /var/www/html/workspace-phorge/phorge-site.php $*"
}
# A command line in the web container, in Phorge's folder.
in_phorge() {
  docker exec "ddev-${NAME}-web" bash -c "cd /var/www/html/phorge && $*"
}

if [ "${COUNTS_ONLY:-}" = 1 ] ; then
  counts="$(site counts < /dev/null)"
  printf '%s\n' "${counts}" | tail -n 1 | python3 -c 'import json, sys; [print(f"{k}: {v}") for k, v in json.loads(sys.stdin.read()).items()]'
  exit 0
fi
if [ "${TIDY_ONLY:-}" = 1 ] ; then
  site tidy < /dev/null
  exit 0
fi

secret() { head -c 200 /dev/urandom | base64 -w0 | tr -dc 'A-Za-z0-9' | head -c "$1" ; }

mkdir -p "${SITE_DIR}"
SITE_DIR="$(cd "${SITE_DIR}" && pwd)"
cd "${SITE_DIR}"

# Phorge's code at the pinned commits: a shallow fetch of each commit, with retries, then checked.
for pair in "phorge ${PHORGE_COMMIT}" "arcanist ${ARCANIST_COMMIT}" ; do
  repo="${pair% *}" ; sha="${pair#* }"
  rm -rf "${repo}" && mkdir -p "${repo}"
  ( cd "${repo}"
    git init -q && git remote add origin "${REPOSITORIES}/${repo}.git"
    for attempt in 1 2 3 4 5 ; do
      git fetch -q --depth 1 origin "${sha}" && break
      [ "${attempt}" = 5 ] && { echo "${repo} could not be fetched from ${REPOSITORIES}/${repo}.git." ; exit 1 ; }
      sleep 5
    done
    git checkout -q FETCH_HEAD
    [ "$(git rev-parse HEAD)" = "${sha}" ] || { echo "${repo} is not at the pinned commit ${sha}: nothing is built from it." ; exit 1 ; }
  )
  echo "Fetched ${repo} at ${sha:0:12}."
done
mkdir -p workspace-phorge
cp "${PACK}/site/phorge-site.php" "${PACK}/site/phorge-phd.sh" workspace-phorge/

# Every request that is no file of the webroot goes to Phorge's index.php, with its path.
printf '%s\n' 'RewriteEngine on' 'RewriteCond %{REQUEST_FILENAME} !-f' 'RewriteRule ^(.*)$ /index.php?__path__=/$1 [B,L,QSA]' > phorge/webroot/.htaccess

# DDEV's php stack: Apache and PHP 8.3, and MariaDB 11.4, as the Webship Workspace builds Phorge; the settings Phorge's
# setup checks ask of MariaDB and PHP.
ddev config --project-type=php --docroot=phorge/webroot --php-version=8.3 --webserver-type=apache-fpm --project-name="${NAME}" \
  --database=mariadb:11.4 < /dev/null
mkdir -p .ddev/mysql .ddev/php
printf '%s\n' '[mysqld]' 'sql_mode=STRICT_ALL_TABLES' 'max_allowed_packet=33554432' 'local_infile=0' > .ddev/mysql/phorge.cnf
printf '%s\n' 'post_max_size = 32M' 'date.timezone = UTC' > .ddev/php/phorge.ini
echo "Starting the project for Phorge ${RELEASE}."
ddev start -y < /dev/null

# Phorge's configuration (the project's MariaDB as root, for its database per application; its address; its mail to
# DDEV's mail catcher), then its storage.
mailers='[{"key":"ci","type":"smtp","options":{"host":"127.0.0.1","port":1025}}]'
in_phorge "./bin/config set mysql.host db && ./bin/config set mysql.user root && ./bin/config set mysql.pass root \
  && ./bin/config set phabricator.base-uri 'https://${NAME}.ddev.site/' && ./bin/config set cluster.mailers '${mailers}' \
  && ./bin/config set pygments.enabled false" > /dev/null
echo "Making Phorge's storage (bin/storage upgrade)."
in_phorge "./bin/storage upgrade --force" > /dev/null

# Its daemons as the project's task, started now that the storage is there.
cat > .ddev/config.phorge.yaml <<'YAMLEOF'
web_environment:
  - PHORGE_ROOT=/var/www/html/phorge
web_extra_daemons:
  - name: phd
    command: bash /var/www/html/workspace-phorge/phorge-phd.sh
    directory: /var/www/html
YAMLEOF
ddev restart < /dev/null

code=''
for attempt in $(seq 1 100) ; do
  code="$(docker exec "ddev-${NAME}-web" curl -s -o /dev/null -m 15 -w '%{http_code}' -H "Host: ${NAME}.ddev.site" http://127.0.0.1/status/ 2>/dev/null || true)"
  [ "${code}" = 200 ] && break
  [ "${attempt}" = 100 ] && { echo "Phorge did not answer (${code:-none})." ; ddev logs --tail 80 < /dev/null || true ; exit 1 ; }
  sleep 3
done

# The username and password provider (sign-up off) and an administrator of this site, its password made for this site
# and never printed; the providers locked. Then the project with its workboard, the accounts of the suite, the tag and
# the sample content.
echo '{}' | site auth
ADMIN_PASSWORD="Aa1.$(secret 20)" python3 -c 'import json, os; print(json.dumps({"name": "webmaster", "password": os.environ["ADMIN_PASSWORD"], "email": "webmaster@example.com", "realname": "Webmaster"}))' | site admin
in_phorge "./bin/auth lock" > /dev/null
python3 - <<'PYEOF' | site project
import json
print(json.dumps({"name": "Webship site", "description": "The project the scenarios work on.", "columns": ["In Progress", "Done"]}))
PYEOF
python3 - "${PASSWORD}" <<'PYEOF' | site accounts
import json, sys
password = sys.argv[1]
accounts = [{"name": name, "email": name + "@example.com", "password": password, "realname": name.capitalize() + " Test", "role": name}
            for name in ["owner", "member", "reader", "stranger"]]
print(json.dumps({"project": "Webship site", "accounts": accounts}))
PYEOF
python3 - <<'PYEOF' | site project
import json
print(json.dumps({"name": "Documentation", "description": "A tag for the tasks about documentation.", "workboard": False}))
PYEOF
python3 - <<'PYEOF' | site sample
import json
tasks = [
    {"title": "The greeting script says Helo instead of Hello", "description": "`greeting.sh` prints **Helo** where it should print **Hello**.",
     "author": "owner", "priority": "high", "owner": "member", "subscribers": ["owner", "member"], "column": "In Progress",
     "comments": [{"author": "owner", "text": "Seen on the test site: the greeting prints Helo."}]},
    {"title": "The usage line spells greeting as greting", "description": "`greeting.sh --help` says greting.",
     "author": "member", "priority": "normal", "column": "Backlog", "tags": ["Documentation"]},
    {"title": "The greeting script ends without a newline", "description": "The last line of the output has no newline.",
     "author": "owner", "priority": "low", "owner": "owner", "column": "Done", "status": "resolved",
     "comments": [{"author": "member", "text": "Checked: the output ends with a newline now."}]},
    {"title": "The release checklist of the greeting", "description": "Only the members of the project see this task.",
     "author": "owner", "priority": "normal", "restricted": True, "column": "Backlog"},
]
print(json.dumps({"project": "Webship site", "tasks": tasks}))
PYEOF
# The sample tasks' search index at once, in this process: the daemons would write it a moment later.
in_phorge "./bin/search index --type task" > /dev/null
site list < /dev/null
echo "Phorge's daemons: $(in_phorge './bin/phd status' 2>/dev/null | grep -c 'phd-daemon' || true) running."

echo "The site: https://${NAME}.ddev.site (Phorge ${RELEASE}, ${PHORGE_COMMIT:0:12})"
[ -n "${GITHUB_ENV:-}" ] && echo "LAUNCH_URL=https://${NAME}.ddev.site" >> "${GITHUB_ENV}"
exit 0
