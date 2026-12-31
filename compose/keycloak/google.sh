#!/bin/bash
# Turns on "Sign in with Google" in the housing-ops realm, new or already in use.
# Runs at every `docker compose up`; without the two Google values it changes nothing.
set -euo pipefail

clean() { printf '%s' "$1" | tr -d '[:space:]"\\'; }
id=$(clean "${GOOGLE_CLIENT_ID:-}")
secret=$(clean "${GOOGLE_CLIENT_SECRET:-}")

if [ -z "$id" ] && [ -z "$secret" ]; then
	echo "Google login: no GOOGLE_CLIENT_ID in .env, nothing to do."
	exit 0
fi
if [ -z "$id" ] || [ -z "$secret" ]; then
	echo "Google login: .env needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET." >&2
	exit 1
fi

server=${KEYCLOAK_URL:-http://keycloak:8080}
config=$(mktemp)
trap 'rm -f "$config"' EXIT
kcadm() { "${KCADM:-/opt/keycloak/bin/kcadm.sh}" "$@" --config "$config"; }

# The password travels in the environment, not among the arguments.
export KC_CLI_PASSWORD="$KEYCLOAK_ADMIN_PASSWORD"
tries=0
until answer=$(kcadm config credentials --server "$server" --realm master --user "$KEYCLOAK_ADMIN" 2>&1); do
	tries=$((tries + 1))
	if [ "$tries" -ge "${KEYCLOAK_TRIES:-60}" ]; then
		echo "Google login: cannot sign in to Keycloak as $KEYCLOAK_ADMIN: $answer" >&2
		exit 1
	fi
	sleep 3
done

provider() {
	cat <<-JSON
		{
			"alias": "google",
			"providerId": "google",
			"enabled": true,
			"trustEmail": true,
			"storeToken": false,
			"linkOnly": false,
			"firstBrokerLoginFlowAlias": "first broker login",
			"config": {
				"clientId": "$id",
				"clientSecret": "$secret",
				"defaultScope": "openid profile email",
				"syncMode": "IMPORT",
				"useJwksUrl": "true"
			}
		}
	JSON
}

path=identity-provider/instances
if kcadm get "$path/google" -r housing-ops >/dev/null 2>&1; then
	provider | kcadm update "$path/google" -r housing-ops -f -
	echo "Google login: updated."
else
	provider | kcadm create "$path" -r housing-ops -f -
	echo "Google login: ready."
fi
