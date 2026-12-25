/** WhatsApp's credentials and message keys, in the object's own database. Whoever has them can read and write as the shop, so they never leave it. */

import { BufferJSON, initAuthCreds, proto, type AuthenticationCreds, type AuthenticationState, type SignalDataTypeMap } from 'baileys';

export class Keys {
  #sql: SqlStorage;
  #dropped = false;
  readonly creds: AuthenticationCreds;

  constructor(sql: SqlStorage) {
    this.#sql = sql;
    sql.exec('CREATE TABLE IF NOT EXISTS keys (type TEXT, id TEXT, value TEXT, PRIMARY KEY (type, id)) WITHOUT ROWID');
    this.creds = this.#read('creds', '') ?? initAuthCreds();
  }

  #read(type: string, id: string) {
    const [row] = this.#sql.exec<{ value: string }>('SELECT value FROM keys WHERE type = ? AND id = ?', type, id);
    return row && JSON.parse(row.value, BufferJSON.reviver);
  }

  #write(type: string, id: string, value: unknown) {
    if (this.#dropped) return;
    if (value) this.#sql.exec('INSERT OR REPLACE INTO keys VALUES (?, ?, ?)', type, id, JSON.stringify(value, BufferJSON.replacer));
    else this.#sql.exec('DELETE FROM keys WHERE type = ? AND id = ?', type, id);
  }

  save() {
    this.#write('creds', '', this.creds);
  }

  /** Deletes everything. A connection that is still closing can no longer write. */
  drop() {
    this.#dropped = true;
    this.#sql.exec('DELETE FROM keys');
  }

  /** In the form that the library asks for. */
  get state(): AuthenticationState {
    return {
      creds: this.creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
          const found: { [id: string]: SignalDataTypeMap[T] } = {};
          for (const id of ids) {
            const value = this.#read(type, id);
            if (value) found[id] = type === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(value) : value;
          }
          return found;
        },
        set: async (data) => {
          for (const [type, values] of Object.entries(data)) {
            // One row for each message, needed only for polls and reactions.
            if (type !== 'message-secret') for (const [id, value] of Object.entries(values)) this.#write(type, id, value);
          }
        },
      },
    };
  }
}
