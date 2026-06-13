// Type declarations for GLSL shader imports
// Allows TypeScript to understand .vert and .frag imports via vite-plugin-glsl

declare module '*.css';
declare module '*.vert' {
  const shader: string;
  export default shader;
}

declare module '*.frag' {
  const shader: string;
  export default shader;
}

declare module '*.glsl' {
  const shader: string;
  export default shader;
}

declare module '*.vert?raw' {
  const shader: string;
  export default shader;
}

declare module '*.frag?raw' {
  const shader: string;
  export default shader;
}
