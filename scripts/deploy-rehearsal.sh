#!/bin/bash
# Rehearses scripts/deploy-release.sh without touching GitHub or production (20 s): the same scripts, real git and real Docker,
# a tiny project, a folder as GitHub and a stand-in for ssh. Run it after changing any deploy script, the Dockerfile's last stage or compose.yaml.
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if docker ps -a --format '{{.Names}}' | grep -qx aurelith || [ -n "$(docker images -q aurelith)" ]; then
  echo "!! AURELITH itself runs in this computer's Docker: not here" >&2; exit 1
fi
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; mkdir -p "$T/bin" "$T/home"; cd "$T" || exit 1
cat > bin/ssh <<'S'
#!/bin/bash
# stands in for ssh: runs the line in the pretend server's home
while [[ "$1" == -* ]]; do [ "$1" = -o ] && shift; shift; done; shift
cd "$FAKE_HOME" && exec bash -c "$*"
S
chmod +x bin/ssh
export PATH="$T/bin:$PATH" FAKE_HOME="$T/home" AURELITH_REPO="$T/gh.git" HOMELAB_URL=http://127.0.0.1:4999 AURELITH_PORT=4999 GIT_CONFIG_GLOBAL="$T/gitconfig"
printf '[user]\nname=t\nemail=t@t\n[init]\ndefaultBranch=main\n' > gitconfig
git init -q --bare gh.git; git init -q work; cd work; git remote add origin "$T/gh.git"
mkdir -p scripts deploy dist docs/shots src node_modules; cp "$W"/scripts/deploy-{release,homelab,sirius}.sh scripts/; cp "$W"/deploy/nginx.conf deploy/; cp "$W"/compose.yaml .
sed -n '/^FROM nginx/,$p' "$W/Dockerfile" | sed 's/COPY --from=build \/app\/dist/COPY dist/' > Dockerfile
echo '{"scripts":{"build":"true","test":"true","smoke":"test ! -e broken"}}' > package.json; echo '{}' > package-lock.json; echo node_modules > .gitignore; echo .logs >> .gitignore; touch node_modules/.package-lock.json
echo '<title>AURELITH one</title>' > dist/index.html; echo a > docs/shots/a.jpg; git add -Af dist .; git commit -qm one; git push -q origin main; git fetch -q
R=scripts/deploy-release.sh; n=0; f=0
t() { local name="$1" want="$2" has="$3"; shift 3; local out rc; out="$("$@" 2>&1 </dev/null)"; rc=$?; n=$((n+1)); if [ $rc = $want ] && [[ "$out" == *"$has"* ]]; then echo "ok   $name"; else f=$((f+1)); echo "FAIL $name (exit $rc)"; echo "$out" | tail -12 | sed 's/^/       /'; fi; }
page() { curl -s http://127.0.0.1:4999/; }
t 'first release, a new server' 0 'released' $R --yes
t 'the page is one' 0 'AURELITH one' page
t 'again: nothing to do' 0 'already live' $R --yes
echo '<title>AURELITH two</title>' > dist/index.html; git add -f dist/index.html; git commit -qm two
t 'dry run changes nothing' 0 'dry run' $R --dry-run
for i in $(seq 60); do git commit -q --allow-empty -m "$i $(printf 'x%.0s' $(seq 2000))"; done
t 'a long list of commits does not end it' 0 'dry run' $R --dry-run
t 'nobody to answer: stops' 1 'nobody here' $R
t 'GitHub untouched so far' 0 '1' git rev-list --count origin/main..main
echo b > docs/shots/a.jpg
touch broken
t 'a failing check releases nothing' 1 'nothing was released' $R --yes
rm broken; echo x > src/new.ts
t 'uncommitted source: stops' 1 'not committed' $R --yes
rm src/new.ts
t 'second release, changed pictures left alone' 0 'released' $R --yes
t 'pictures still there' 0 'M docs/shots/a.jpg' git status --short
t 'the page is two' 0 'AURELITH two' page
t 'status' 0 'live  ' $R status
echo 'RUN false' >> Dockerfile; git commit -qam 'broken build'
t 'a build that fails on the server' 1 'not released' $R --yes
t 'two still answers' 0 'AURELITH two' page
git revert -q --no-edit HEAD 2>/dev/null || { git checkout -q -- docs/shots; git revert --no-edit HEAD >/dev/null; }
t 'rollback' 0 'live: ' $R rollback --yes
t 'one is back' 0 'AURELITH one' page
t 'rollback undone' 0 'live: ' $R rollback --yes
t 'two is back' 0 'AURELITH two' page
t 'the next release after a repair' 0 'released' $R --yes
git clone -q "$T/gh.git" "$T/other"; (cd "$T/other"; git commit -q --allow-empty -m theirs; git push -q origin main)
t 'GitHub is ahead: stops' 1 'newer commit' $R --yes
git commit -q --allow-empty -m mine
t 'gone different ways: stops' 1 'different ways' $R --yes
( flock 8; sleep 3 ) 8>.git/aurelith-release.lock & sleep 0.3
t 'two at once: the second stops' 1 'another release' $R --yes
wait; FAKE_HOME=/nowhere t 'server not reachable: stops before anything' 1 '' $R --yes
t 'unknown word' 2 'unknown' $R --forse
docker compose -p aurelith down >/dev/null 2>&1; docker rm -f aurelith >/dev/null 2>&1; docker rmi -f aurelith:latest aurelith:previous >/dev/null 2>&1
echo "$n checks, $f failed"; [ "$f" = 0 ]
