autoload -Uz add-zsh-hook
zmodload zsh/datetime zsh/stat 2>/dev/null

typeset -g _ccpr_dir=${${(%):-%x}:A:h}

_ccpr_is_armed() {
  emulate -LR zsh
  local -a modified
  zstat -A modified +mtime $_ccpr_dir/armed 2>/dev/null || return 1
  (( EPOCHSECONDS - modified[1] < 600 ))
}

_ccpr_terminal_is_fresh() {
  emulate -LR zsh
  local process_name
  case ${TERM_PROGRAM:-} in
    ghostty) process_name=ghostty ;;
    iTerm.app) process_name=iTerm2 ;;
    Apple_Terminal) process_name=Terminal ;;
    WezTerm) process_name=wezterm-gui ;;
    *) return 1 ;;
  esac
  local terminal_pid=$(pgrep -x -o $process_name 2>/dev/null)
  [[ -n $terminal_pid ]] || return 1
  local elapsed=$(ps -o etime= -p $terminal_pid 2>/dev/null)
  elapsed=${elapsed// /}
  [[ $elapsed =~ '^([0-9]+):[0-9]{2}$' ]] && (( match[1] < 5 ))
}

_ccpr_load_runner() {
  emulate -LR zsh
  [[ -r $_ccpr_dir/runner ]] || return 1
  reply=("${(@f)$(<$_ccpr_dir/runner)}")
  [[ -x ${reply[1]:-} && -r ${reply[2]:-} ]] || {
    print -u2 "ccpr: Claude sessions are not being saved (${reply[1]:-node} or ${reply[2]:-the ccpr copy} is gone). Run: npx ccpr-tool doctor --fix"
    return 1
  }
}

_ccpr_claim_on_first_prompt() {
  emulate -LR zsh
  add-zsh-hook -d precmd _ccpr_claim_on_first_prompt
  local -a reply
  _ccpr_load_runner || return 0
  local -a runner=("${reply[@]}")
  local -a claim_flags
  if _ccpr_is_armed; then
    claim_flags=()
  elif [[ -e $_ccpr_dir/auto-off ]]; then
    return 0
  elif _ccpr_terminal_is_fresh; then
    claim_flags=(--fresh)
  else
    return 0
  fi
  local -a fields=("${(@f)$($runner claim "$PWD" $claim_flags 2>/dev/null)}")
  (( ${#fields} == 3 )) || return 0
  print -rn -- "Resume Claude session \"${fields[1]}\"? [Enter = yes, n = skip] "
  local answer
  read -r answer
  if [[ $answer == n ]]; then
    [[ ${claim_flags[1]:-} == --fresh ]] && rmdir -- $_ccpr_dir/claims/${fields[2]} 2>/dev/null
    return 0
  fi
  cd -- ${fields[3]} && claude --resume ${fields[2]}
}

(( $+commands[ccpr] )) || ccpr() {
  emulate -LR zsh
  [[ -r $_ccpr_dir/runner ]] || {
    print -u2 "ccpr: not installed. Run: npx ccpr-tool install"
    return 1
  }
  local -a reply
  _ccpr_load_runner || return 1
  $reply "$@"
}

if [[ -o interactive && -t 0 && -t 1 ]]; then
  add-zsh-hook precmd _ccpr_claim_on_first_prompt
fi
