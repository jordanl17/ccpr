# ccpr

[![npm version](https://img.shields.io/npm/v/ccpr-tool)](https://www.npmjs.com/package/ccpr-tool) [![npm downloads](https://img.shields.io/npm/dm/ccpr-tool)](https://www.npmjs.com/package/ccpr-tool)

![ccpr: Resume every Claude Code session in your terminal after a restart.](docs/banner.svg)

ccpr is for those of us who hoard Claude Code sessions. Sessions left open for days use more and more memory, until the Mac slows down and needs a restart. Restarting closes every tab, and the record of which sessions were open goes with them.

`claude --resume` lists past sessions newest first. It has no record of which ones were open in a tab, so a session you've had open for six weeks sits below every newer one and you have to scroll past them to find it.

ccpr notes which sessions are open every 60 seconds. After a restart, or after you quit the terminal, each new tab offers to resume one of them.

Not affiliated with Anthropic. Claude and Claude Code are Anthropic's products.

## Requirements

- macOS and zsh. Nothing else is supported.
- Node 22 or later.
- Claude Code, run from a terminal.

## Install

```sh
npx ccpr-tool install
```

`ccpr install`:

- copies itself into `~/.local/share/ccpr`, so it keeps working after npm clears its cache
- writes a launch agent (`dev.ccpr.snapshot`) that runs that copy every 60 seconds, using the absolute path of the node binary that ran the installer
- adds one line to `~/.zshrc` (marked `# ccpr:managed`) that sources a small shell hook
- takes a first snapshot
- copies snapshots from the earlier `cc-sessions` prototype, if you have one

Open a new terminal tab afterwards. The hook loads there and adds a `ccpr` command to your shell. To upgrade, run `npx ccpr-tool@latest install` again.

## Use

After a restart:

```sh
ccpr
```

This lists the sessions that were running and are not running now, each with a `cd ... && claude --resume ...` line you can copy. In a terminal it also lets you pick which sessions to queue.

```sh
ccpr arm
```

This queues every pending session for 10 minutes. Press Cmd-T once per session. Each new tab asks `Resume Claude session "<name>"? [Enter = yes, n = skip]` and, on Enter, runs the resume command in the right folder.

```sh
ccpr resume
```

This resumes the pending session that was launched from the current folder, in this tab. If several match, you pick one. It refuses to run inside Claude Code, and if nothing is pending for the folder it points you to `ccpr list`.

If your terminal app was started in the last five minutes, a new tab also claims the session that was launched from that tab's folder, without running `ccpr arm`. This helps when the terminal restores your tabs on its own. The freshness check knows Ghostty, iTerm2, Terminal and WezTerm.

### Turn off the automatic prompt

```sh
ccpr auto off
```

This stops new tabs offering a resume on their own after the terminal app starts. Tabs opened after `ccpr arm` still ask. `ccpr auto on` turns it back on, and `ccpr auto` shows the current state.

## Commands

| Command | What it does |
| --- | --- |
| `ccpr`, `ccpr list` | Show pending sessions and offer to queue some |
| `ccpr arm` | Queue all pending sessions for 10 minutes |
| `ccpr resume` | Resume a pending session launched from the current folder |
| `ccpr auto on\|off` | Turn the offer in a freshly started terminal on or off |
| `ccpr install` | Install the launch agent and shell hook |
| `ccpr uninstall` | Remove them and offer to delete saved data |
| `ccpr snapshot` | Save live sessions (run by launchd) |
| `ccpr doctor` | Check the installation and offer repairs |

## How it works

Claude Code writes `~/.claude/sessions/<pid>.json` for each live session and removes it when the session exits. Every minute ccpr reads those files, keeps interactive CLI sessions whose process has a real terminal, and writes a timestamped file under `~/.local/share/ccpr/snapshots` (`$XDG_DATA_HOME/ccpr` if set).

- If nothing changed since the last snapshot, ccpr renames the latest file and writes no new one.
- A snapshot is never written when no sessions are running, so closing every session during shutdown cannot erase the record.
- When a snapshot run finds no sessions, ccpr writes a restore point once: the sessions from snapshots within 180 seconds of the newest snapshot, merged with any restore point from the last 24 hours.
- Pending sessions are those in a restore point under 24 hours old, in snapshots within 180 seconds of the newest snapshot, or in snapshots within 180 seconds of the last snapshot taken before the Mac started, minus sessions that are running now. Quitting the terminal and resuming one session leaves the others on the list, and the same holds after a restart.
- `claude --resume` only finds a session from the folder its transcript was stored under. ccpr picks the first folder, from the launch folder and the folders recorded in the transcript, whose name matches the transcript's project directory.

Each session is claimed by one tab only, using an atomic directory per session id.

## Limitations

- ccpr relies on `~/.claude/sessions`, which Claude Code does not document. A Claude Code update can change or remove it. `ccpr doctor` warns when Claude processes with a terminal are running but none of them can be saved.
- It does not restore terminal layout, scrollback or unsent prompts.
- If two sessions start in the same folder, each can come back in the other's tab.
- The launch agent stores the path of the node binary. If that node is removed, for example by a version manager, new shells print a warning until you run `npx ccpr-tool doctor --fix`.
- The shell hook runs once per new shell. It does nothing unless the queue is armed or the terminal app started recently, and `ccpr auto off` ignores the recent start.

## Uninstall

```sh
ccpr uninstall
```

## Development

```sh
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Tests use temporary directories and fakes for processes and launchd. They never touch your real home folder.

## Licence

MIT
