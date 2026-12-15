# Installed version

EM4me comes as an installed and as a portable version. The installed version is set up under Windows by the setup wizard `EM4me-<Version>-Setup.exe`. Afterwards it appears in the Windows program list, in the Start menu and with a shortcut on the desktop. What the version without installation does differently is described on the page [Portable version](portable-version.md).

## Installing

The setup wizard leads through its pages in this order:

1. **Who it is installed for:** only for you or for all users of the computer.
2. **Destination folder:** The wizard proposes a folder; you can choose a different one.
3. **File association:** the choice whether Markdown files are opened with EM4me (section "File association").
4. **Installation:** Only now does the wizard copy the program and set the association, if it was chosen.
5. **Completion:** On the last page you can start EM4me right away.

## File association

The page **"File association"** appears after the choice of the destination folder and before the installation step. It names the file extensions `.md`, `.markdown`, `.mdown` and `.mkd` and carries the switch **"Register EM4me for Markdown files"**, which is preselected. The page appears in the language of the setup wizard if that is German, English, Spanish, French or Italian, and in English for any other language.

- **Switch set:** EM4me is entered as the program for opening these four extensions and additionally appears in their "Open with" list. A double-click on a Markdown file in the file manager then opens it in EM4me. The association takes effect immediately, without signing in again.
- **Switch cleared:** The wizard sets no association. Markdown files keep opening with the program that was responsible for them before; in EM4me you open them via "File → Open File…".

The association applies only to the Windows account the setup wizard runs under, even if EM4me is installed for all users; usually that is the signed-in user.

## Installing over an earlier version

If you install a new version over one that is already installed, the wizard shows the choice of the destination folder, as it does on a first installation. The page "File association" also appears again, with the switch preselected, and its choice applies to the new version:

- If the switch stays set, the association exists afterwards as before.
- If you clear it, no association of EM4me exists afterwards. The wizard only takes back what EM4me itself entered, by the same rules as when removing it (section "Removing EM4me").

Your settings are kept when installing over an earlier version.

## Changing the association later

The choice made during installation can be changed in Windows at any time, without reinstalling EM4me:

- **For all files of an extension:** in the Windows settings under **"Apps → Default apps"**. There you choose, for an extension such as `.md`, the program that is to open it, for example EM4me or another one.
- **For a single file:** in the file manager via the context menu of the file, **"Open with"**. If the installation entered EM4me, it is listed there.

## Removing EM4me

EM4me is removed via the Windows program list. In doing so, the uninstallation takes back only its own entries of the file association:

- The default of an extension is only cleared if it still points to EM4me. If you have chosen another program as the default in the meantime, that choice remains.
- The entries of other programs in the "Open with" list are kept.

Your settings and your documents are kept when removing EM4me. The settings lie in the user profile; a later installation keeps using them.

## The portable version

The portable version makes no file association and does not appear in the Windows program list. Details on the page [Portable version](portable-version.md).
