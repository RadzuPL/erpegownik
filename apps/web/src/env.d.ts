// Stylesheets are bundled by esbuild (scripts/build.mjs); TypeScript only needs to know the import is valid.
declare module '*.css';

// Pictures imported by the code become files with a hashed name; the import is their address.
declare module '*.webp' {
  const url: string;
  export default url;
}
