/** The shapes of tasks and team notes, shared by the server and the dashboard. */

export type TaskKind = 'orders' | 'chats' | 'team' | 'campaigns' | 'stock' | 'prices';
export interface Task {
  key: string; kind: TaskKind; title: string; detail: string; evidence: string; urgent: boolean;
  /** Where the dashboard opens it. */
  link: string;
  /** What one click does, for tasks that need no reading first. */
  act?: { label: string; path: string; body: object };
  due?: number; member?: string | null; by?: string;
}
export interface TaskList { open: Task[]; skipped: Task[]; done: { id: number; title: string; at: number; by: string }[] }
export interface OrderExtras { assigned: { id: string; name: string } | null; notes: { name: string; text: string; at: number }[] }
