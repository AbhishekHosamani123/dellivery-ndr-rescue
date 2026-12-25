/** The part of Node's own database that the tests use. */
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string);
    exec(query: string): void;
    prepare(query: string): { all(...values: SqlStorageValue[]): Record<string, SqlStorageValue>[] };
  }
}
