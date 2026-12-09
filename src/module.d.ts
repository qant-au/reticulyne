declare module '*.svg' {
  const content: React.FunctionComponent<React.SVGAttributes<SVGElement>>;
  export default content;
}

// A recorded Signal K run (scripts/record-signalk.mjs), emitted as a file:
// its URL. Used by the Signal K example.
declare module '*.jsonl.gz' {
  const url: string;
  export default url;
}
