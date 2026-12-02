// expect: react/jsx-no-script-url, no-script-url
export function ScriptLink() {
  return <a href="javascript:void(0)">Open</a>;
}
