import {
  createDefaultWorldDocument,
  createEntityId,
  DashboardConfig,
  EnvironmentOverride,
  SyncState,
  WORLD_ASSET_CATALOG,
  WorldDocument,
  WorldEntity,
  WorldEntityType,
} from './worldTypes';

export type WorldEvent =
  | { type: 'world_loaded'; doc: WorldDocument }
  | { type: 'entity_added'; entity: WorldEntity }
  | { type: 'entity_updated'; entity: WorldEntity }
  | { type: 'entity_deleted'; entityId: string }
  | { type: 'environment_changed'; environment: EnvironmentOverride }
  | { type: 'dashboard_changed'; dashboard: DashboardConfig }
  | { type: 'sync_changed'; syncState: SyncState; message: string; hasUnsavedChanges: boolean };

type Listener = (event: WorldEvent) => void;

const MAX_UNDO = 45;

/**
 * Shared canonical WorldState manager connecting the Admin Studio directly
 * to the running ManikganjSimulator 3D engine with Undo/Redo & event bus.
 */
export class WorldStore {
  private doc: WorldDocument;
  private listeners = new Set<Listener>();
  private undoStack: WorldDocument[] = [];
  private redoStack: WorldDocument[] = [];
  private syncState: SyncState = 'local_saved';
  private syncMessage = 'Ready';
  private hasUnsavedChanges = false;
  private dragSnapshot: WorldDocument | null = null;

  constructor(initial?: WorldDocument) {
    this.doc = initial ? structuredClone(initial) : createDefaultWorldDocument();
  }

  public getDocument(): WorldDocument {
    return this.doc;
  }

  public getEntities(): WorldEntity[] {
    return Object.values(this.doc.entities);
  }

  public getEntity(id: string): WorldEntity | undefined {
    return this.doc.entities[id];
  }

  public getSyncInfo() {
    return {
      syncState: this.syncState,
      message: this.syncMessage,
      hasUnsavedChanges: this.hasUnsavedChanges,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
    };
  }

  public setSyncState(syncState: SyncState, message: string, hasUnsavedChanges?: boolean) {
    this.syncState = syncState;
    this.syncMessage = message;
    if (typeof hasUnsavedChanges === 'boolean') {
      this.hasUnsavedChanges = hasUnsavedChanges;
    }
    this.emit({
      type: 'sync_changed',
      syncState: this.syncState,
      message: this.syncMessage,
      hasUnsavedChanges: this.hasUnsavedChanges,
    });
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(ev: WorldEvent) {
    this.listeners.forEach((fn) => fn(ev));
  }

  private pushUndo(snapshot?: WorldDocument) {
    this.undoStack.push(structuredClone(snapshot ?? this.doc));
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
    this.hasUnsavedChanges = true;
    this.syncState = 'draft';
    this.syncMessage = 'Unsaved changes';
    this.emit({
      type: 'sync_changed',
      syncState: this.syncState,
      message: this.syncMessage,
      hasUnsavedChanges: this.hasUnsavedChanges,
    });
  }

  /** Coalesces rapid gizmo drag updates into a single Undo step */
  public beginTransformBatch() {
    if (!this.dragSnapshot) {
      this.dragSnapshot = structuredClone(this.doc);
    }
  }

  public endTransformBatch() {
    if (this.dragSnapshot) {
      this.pushUndo(this.dragSnapshot);
      this.dragSnapshot = null;
    }
  }

  public loadDocument(next: WorldDocument, markSynced = false) {
    this.doc = structuredClone(next);
    this.undoStack = [];
    this.redoStack = [];
    this.hasUnsavedChanges = !markSynced;
    if (markSynced) {
      this.syncState = next.status === 'published' ? 'published' : 'local_saved';
      this.syncMessage = next.status === 'published' ? `Published v${next.publishedVersion ?? next.version}` : 'Saved locally';
    }
    this.emit({ type: 'world_loaded', doc: this.doc });
    this.emit({
      type: 'sync_changed',
      syncState: this.syncState,
      message: this.syncMessage,
      hasUnsavedChanges: this.hasUnsavedChanges,
    });
  }

  public addEntityFromCatalog(
    type: WorldEntityType,
    position: [number, number, number],
    rotY = 0
  ): WorldEntity {
    const def = WORLD_ASSET_CATALOG.find((x) => x.type === type) ?? WORLD_ASSET_CATALOG[0];
    this.pushUndo();
    const id = createEntityId(type);
    const entity: WorldEntity = {
      id,
      name: `${def.label} ${Object.keys(this.doc.entities).length + 1}`,
      type: def.type,
      category: def.category,
      position: [Number(position[0].toFixed(2)), Number(position[1].toFixed(2)), Number(position[2].toFixed(2))],
      rotation: [0, Number(rotY.toFixed(3)), 0],
      scale: [...def.defaultScale],
      visible: true,
      locked: false,
      parentId: null,
      colorTint: null,
      props: { ...def.defaultProps },
      collider: def.defaultCollider ? { ...def.defaultCollider } : null,
    };
    this.doc.entities[id] = entity;
    this.doc.updatedAtIso = new Date().toISOString();
    this.emit({ type: 'entity_added', entity });
    return entity;
  }

  public updateEntity(
    id: string,
    patch: Partial<WorldEntity>,
    skipUndo = false
  ): WorldEntity | null {
    const cur = this.doc.entities[id];
    if (!cur) return null;
    if (!skipUndo) this.pushUndo();
    const next: WorldEntity = {
      ...cur,
      ...patch,
      id: cur.id, // Immutable stable ID
      props: patch.props ? { ...cur.props, ...patch.props } : cur.props,
    };
    this.doc.entities[id] = next;
    this.doc.updatedAtIso = new Date().toISOString();
    this.emit({ type: 'entity_updated', entity: next });
    return next;
  }

  public duplicateEntity(id: string): WorldEntity | null {
    const cur = this.doc.entities[id];
    if (!cur) return null;
    this.pushUndo();
    const newId = createEntityId(cur.type);
    const copy: WorldEntity = {
      ...structuredClone(cur),
      id: newId,
      name: `${cur.name} (Copy)`,
      protected: false,
      locked: false,
      position: [cur.position[0] + 6, cur.position[1], cur.position[2] + 6],
    };
    this.doc.entities[newId] = copy;
    this.doc.updatedAtIso = new Date().toISOString();
    this.emit({ type: 'entity_added', entity: copy });
    return copy;
  }

  public deleteEntity(id: string): { ok: boolean; error?: string } {
    const cur = this.doc.entities[id];
    if (!cur) return { ok: false, error: 'Entity not found.' };
    if (cur.protected) {
      return { ok: false, error: 'Protected engine landmark cannot be deleted (you can hide it instead).' };
    }
    this.pushUndo();
    // Unparent any children belonging to a deleted group
    if (cur.type === 'group') {
      for (const other of Object.values(this.doc.entities)) {
        if (other.parentId === id) {
          other.parentId = null;
          this.emit({ type: 'entity_updated', entity: other });
        }
      }
    }
    delete this.doc.entities[id];
    this.doc.updatedAtIso = new Date().toISOString();
    this.emit({ type: 'entity_deleted', entityId: id });
    return { ok: true };
  }

  public groupEntities(ids: string[], groupName = 'Group'): WorldEntity | null {
    const valid = ids.map((id) => this.doc.entities[id]).filter((e): e is WorldEntity => Boolean(e) && !e.protected);
    if (valid.length < 2) return null;
    this.pushUndo();
    const cx = valid.reduce((a, e) => a + e.position[0], 0) / valid.length;
    const cz = valid.reduce((a, e) => a + e.position[2], 0) / valid.length;
    const gid = createEntityId('grp');
    const group: WorldEntity = {
      id: gid,
      name: `${groupName} (${valid.length})`,
      type: 'group',
      category: 'props',
      position: [cx, 0, cz],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      parentId: null,
      colorTint: null,
      props: {},
      collider: null,
    };
    this.doc.entities[gid] = group;
    this.emit({ type: 'entity_added', entity: group });
    for (const child of valid) {
      child.parentId = gid;
      this.emit({ type: 'entity_updated', entity: child });
    }
    this.doc.updatedAtIso = new Date().toISOString();
    return group;
  }

  public ungroupEntity(groupId: string): boolean {
    const g = this.doc.entities[groupId];
    if (!g || g.type !== 'group') return false;
    this.pushUndo();
    for (const e of Object.values(this.doc.entities)) {
      if (e.parentId === groupId) {
        e.parentId = null;
        this.emit({ type: 'entity_updated', entity: e });
      }
    }
    delete this.doc.entities[groupId];
    this.emit({ type: 'entity_deleted', entityId: groupId });
    return true;
  }

  public updateEnvironment(patch: Partial<EnvironmentOverride>) {
    this.pushUndo();
    this.doc.environment = { ...this.doc.environment, ...patch };
    this.doc.updatedAtIso = new Date().toISOString();
    this.emit({ type: 'environment_changed', environment: this.doc.environment });
  }

  public updateDashboard(patch: Partial<DashboardConfig>) {
    this.pushUndo();
    this.doc.dashboard = { ...this.doc.dashboard, ...patch };
    this.doc.updatedAtIso = new Date().toISOString();
    this.emit({ type: 'dashboard_changed', dashboard: this.doc.dashboard });
  }

  public bumpVersionOnSave(uid: string | null, status: 'draft' | 'published'): WorldDocument {
    this.doc.version += 1;
    this.doc.updatedAtIso = new Date().toISOString();
    this.doc.updatedByUid = uid;
    this.doc.status = status;
    if (status === 'published') {
      this.doc.publishedVersion = this.doc.version;
    }
    this.hasUnsavedChanges = false;
    return this.doc;
  }

  public undo(): boolean {
    if (this.undoStack.length === 0) return false;
    this.redoStack.push(structuredClone(this.doc));
    this.doc = this.undoStack.pop()!;
    this.hasUnsavedChanges = true;
    this.syncState = 'draft';
    this.syncMessage = 'Undone';
    this.emit({ type: 'world_loaded', doc: this.doc });
    this.emit({
      type: 'sync_changed',
      syncState: this.syncState,
      message: this.syncMessage,
      hasUnsavedChanges: true,
    });
    return true;
  }

  public redo(): boolean {
    if (this.redoStack.length === 0) return false;
    this.undoStack.push(structuredClone(this.doc));
    this.doc = this.redoStack.pop()!;
    this.hasUnsavedChanges = true;
    this.syncState = 'draft';
    this.syncMessage = 'Redone';
    this.emit({ type: 'world_loaded', doc: this.doc });
    this.emit({
      type: 'sync_changed',
      syncState: this.syncState,
      message: this.syncMessage,
      hasUnsavedChanges: true,
    });
    return true;
  }
}
