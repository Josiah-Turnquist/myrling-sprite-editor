# Builds the page out of src/, and the Mac app around it. Needs only the Xcode command
# line tools:
#   xcode-select --install
# Then:
#   make build              puts index.html together out of src/
#   make test               builds it and runs tests/: the page's, then the Mac code's
#                           (test-page and test-mac run one of the two)
#   make rules              copies the art limits from the game's packer (needs the game)
#   make app                builds dist/Myrling.app
#   make run                builds and opens it
#   make site               rules, build and test, then publishes the page to docs/;
#                           a failing test publishes nothing (run before committing)
#   make release VERSION=…  stamps a version, tags it, ready to push
#   make clean              removes dist
#
# The app is built for both Apple silicon and Intel, and for the oldest macOS that
# mac/Info.plist admits to (LSMinimumSystemVersion) rather than whatever this machine
# runs: swiftc on its own targets the macOS it is running on, which would quietly
# raise the bar for everyone who downloads a release. There is no Apple Developer
# account involved: the app is ad-hoc signed, which runs fine on the machine that
# built it. index.html is in the repository already built; open it in a browser.
#
# The download other people get is built the same way, by .github/workflows/release.yml
# on a Mac runner, when a tag is pushed. That is the only place an Apple Developer ID
# comes into it, and only if the certificate secrets are set; see the workflow.

APP := dist/Myrling.app
MIN := $(shell /usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' mac/Info.plist)

build:
	@python3 tools/build.py

# the tests run in WebKit, the engine the app shows the page in
TESTER := dist/build/myrling-test
$(TESTER): tools/test.swift
	@mkdir -p dist/build
	swiftc -o $@ $<

test: test-page test-mac

test-page: build $(TESTER)
	@$(TESTER) index.html tests

# everything in mac/ but the window and the few lines that start it
MACTESTER := dist/build/myrling-mac-test
MACCODE := $(filter-out mac/main.swift mac/Window.swift,$(wildcard mac/*.swift))
$(MACTESTER): $(MACCODE) tests/mac/main.swift
	@mkdir -p dist/build
	swiftc -o $@ $^

test-mac: build $(MACTESTER)
	@$(MACTESTER)

# What the checks refuse has to be what the packer refuses, so its limits are copied and
# then every sprite the game has is put through both. Without the game on this machine it
# leaves the limits as they are.
rules: $(TESTER)
	@node tools/rules.mjs
	@python3 tools/build.py
	@if [ -d dist/build/game ]; then $(TESTER) index.html dist/build/game; fi

app: build
	mkdir -p "$(APP)/Contents/MacOS" "$(APP)/Contents/Resources" dist/build
	swiftc -O -target arm64-apple-macos$(MIN) -o dist/build/Myrling-arm64 mac/*.swift
	swiftc -O -target x86_64-apple-macos$(MIN) -o dist/build/Myrling-x86_64 mac/*.swift
	lipo -create -output "$(APP)/Contents/MacOS/Myrling" dist/build/Myrling-arm64 dist/build/Myrling-x86_64
	cp mac/Info.plist "$(APP)/Contents/Info.plist"
	cp index.html mac/bridge.js mac/AppIcon.icns "$(APP)/Contents/Resources/"
	codesign --force --sign - "$(APP)"
	@echo 'Built $(APP)'

run: app
	open "$(APP)"

# redraws mac/AppIcon.icns, docs/logo.png and docs/favicon.png from mac/make-icon.py
icon:
	python3 mac/make-icon.py

# docs/ is the GitHub Pages site: the landing page, the editor itself as
# editor.html, and update.json — the manifest the Mac app reads to find out a
# newer editor page exists. Run this after editing src/ so the hosted copy
# keeps up: when the page changed, it gives it today's version number, copies it
# across, and writes update.json with the page's sha256 and an Ed25519 signature
# over both. When it did not, the published page and its signature stay as they
# are and only the app half of update.json is refreshed; `python3 tools/publish.py
# --force` publishes a new version anyway.
#
# Signing needs the private key at ~/.myrling/update-key.b64. It lives outside
# the repository and is never committed or copied into CI. When a signature is
# needed and the key is not there, this fails and writes nothing at all: the app
# refuses an update whose signature does not
# check out, so an unsigned or stale manifest would quietly stop everybody's
# updates. Losing the key means no one can be updated again — keep a backup.
site: rules test
	python3 tools/publish.py

# Cuts a release of the Mac app: stamps the version into mac/Info.plist,
# republishes the site, commits that and tags it. Pushing the tag is what
# actually builds the download, and is left to you.
release:
	@tools/release.sh "$(VERSION)"

clean:
	rm -rf dist

.PHONY: build test test-page test-mac rules app run icon site release clean
