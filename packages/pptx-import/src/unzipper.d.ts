declare module 'unzipper' {
  export interface ZipEntry {
    path: string;
    type: string;
    buffer: () => Promise<Buffer>;
  }
  export interface ZipDirectory {
    files: ZipEntry[];
  }
  export const Open: {
    buffer: (data: Buffer) => Promise<ZipDirectory>;
  };
}
