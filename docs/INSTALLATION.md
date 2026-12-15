# Installing Snag manually

[العربية](INSTALLATION.ar.md)

Snag isn't in every browser's store yet, so these are the steps to install it by hand. Pick your browser:

| Browser | File to download from [Releases](../../../releases/latest) | Section |
|---|---|---|
| Chrome, Brave, Vivaldi, Arc | `snag-chrome-<version>.zip` | [Chrome](#chrome-brave-vivaldi-arc) |
| Microsoft Edge | `snag-edge-<version>.zip` | [Edge](#microsoft-edge) |
| Opera | `snag-chrome-<version>.zip` | [Opera](#opera) |
| Opera GX | `snag-chrome-<version>.zip` | [Opera GX](#opera-gx) |
| Firefox 140+ | `snag-firefox-<version>.xpi` | [Firefox](#firefox) |

`snag-chrome` and `snag-edge` are the full versions, with YouTube and Snag's own updater. The `snag-opera` and `snag-chrome-webstore` files are store builds; you don't need them for a manual install.

## Before you start (Chromium browsers)

1. Download `snag-chrome-<version>.zip` (`snag-edge-<version>.zip` for Edge).
2. Unzip it somewhere permanent, for example `Documents/Snag`. The browser loads Snag from this folder every time it starts, so don't delete or move it later.
3. Check that the folder you'll pick has `manifest.json` directly inside it.

## Chrome, Brave, Vivaldi, Arc

![Installing Snag in Chrome](install/chrome.gif)

1. Open `chrome://extensions`. In Brave it's `brave://extensions`, in Vivaldi `vivaldi://extensions`; Arc opens Chrome's page.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**.
4. Pick the unzipped Snag folder and confirm.
5. Snag appears under **All Extensions**. Click the puzzle-piece button next to the address bar and pin Snag so it's always one click away.

## Microsoft Edge

![Installing Snag in Microsoft Edge](install/edge.gif)

1. Open `edge://extensions`.
2. Turn on **Developer mode**. In Edge the switch is at the bottom of the left-hand menu.
3. Click **Load unpacked** at the top of the page.
4. Pick the unzipped `snag-edge` folder and confirm.
5. Snag appears under **From other sources**. Click the Extensions button next to the address bar and choose the eye icon to show Snag in the toolbar.

Snag isn't on Microsoft Edge Add-ons; it updates itself from GitHub (see [Updating](#updating)).

## Opera

![Installing Snag in Opera](install/opera.gif)

1. Open `opera://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**.
4. Pick the unzipped Snag folder and confirm.
5. Snag appears in the list. Open the extensions menu next to the address bar and pin Snag.

## Opera GX

![Installing Snag in Opera GX](install/opera-gx.gif)

Opera GX uses the same page and steps as Opera:

1. Open `opera://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Pick the unzipped Snag folder and confirm.
5. Pin Snag from the extensions menu.

## Firefox

![Installing Snag in Firefox](install/firefox.gif)

Firefox only installs add-ons signed by Mozilla, so use the `.xpi` file from Releases, not the zip.

1. Open `about:addons`.
2. Click the gear button.
3. Choose **Install Add-on From File…**.
4. Pick `snag-firefox-<version>.xpi`.
5. Firefox lists what Snag needs access to. Click **Add**.
6. Click **Okay**. Snag is installed. Pin it from the Extensions button (puzzle piece) in the toolbar.

Quicker alternative: drag the `.xpi` file onto any Firefox window and click **Add**.

For testing an unsigned build: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `manifest.json` inside the unzipped `snag-firefox` folder. Firefox removes temporary add-ons when it restarts.

## Updating

| Install | How it updates |
|---|---|
Snag checks for a new version when the browser starts and once a day. When there is one, you get a notification and a banner at the top of Snag's panel.

| Install | What the button does |
|---|---|
| Chrome, Edge, Brave, Vivaldi, Opera (`snag-chrome`, `snag-edge`) | **Update**: Snag installs it. The first time, it asks you to pick its own folder, then it replaces its files and restarts. If you turn off **Settings → About → Install updates inside Snag**, the button says **Download** and opens the release page instead. |
| Firefox (`.xpi`) | **Download**: opens the release page. Download the new `.xpi` and install it the same way as the first time; Firefox replaces the old version. |

To update by hand in a Chromium browser: unzip the new release over the same folder, then click the reload button on Snag's card in the extensions page.

Your settings and download history are kept when you update.

## Removing Snag

Open the browser's extensions page (`chrome://extensions`, `edge://extensions`, `opera://extensions`, `about:addons`), click **Remove** on Snag's card, then delete the unzipped folder.

## If something goes wrong

| Message or problem | Fix |
|---|---|
| "Manifest file is missing or unreadable" | You picked the wrong folder. Pick the one with `manifest.json` directly inside it, not its parent folder or the zip file. |
| Snag disappeared after restarting the browser | The unzipped folder was moved or deleted. Put it back, or unzip again and load it again. |
| The browser warns about developer-mode extensions at startup | Dismiss the message to keep Snag; the warning is for every extension that isn't from a store. |
| Firefox: "This add-on could not be installed because it has not been verified" | You used the unsigned zip. Install the `.xpi` from Releases instead. |
| **Load unpacked** is missing | **Developer mode** is off. Turn it on (step 2). |
| A work or school computer blocks it | Your organization's policy controls extensions. Ask your administrator. |

---

The Chrome animation is recorded in Chrome for Testing (same extensions page as Chrome); the file picker in every animation is drawn because the real one belongs to your operating system. The Edge, Opera, Opera GX and Firefox pages are drawn to match those browsers.
