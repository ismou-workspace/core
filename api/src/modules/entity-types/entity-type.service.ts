import { posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  APP_PROTOCOL_PATHS,
  appEndpoint,
  type EntityHandler,
  type EntityKind,
  type EntityTypeDefinition,
  entityAction,
  fillPath,
  type Locale,
} from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { AppGateway, AppTemplate } from '../apps/app.gateway';
import type { AppService } from '../apps/app.service';

/**
 * Every type the given manifests declare, by id: the definition of the highest version (see
 * docs/architecture/entities/entity-types.md). Two definitions of one version are equal: the
 * core refuses a manifest declaring otherwise (`typeConflicts`).
 */
export function mergeEntityTypes(
  declarations: readonly (readonly EntityTypeDefinition[])[],
): EntityTypeDefinition[] {
  const merged = new Map<string, EntityTypeDefinition>();
  for (const type of declarations.flat()) {
    const known = merged.get(type.id);
    if (!known || type.version > known.version) merged.set(type.id, type);
  }
  return [...merged.values()].sort((left, right) => left.id.localeCompare(right.id));
}

/**
 * What makes `types` conflict with the types others declare, as sentences: one id and version
 * with other contents. Deep equality ignores the order of keys: definitions compare as JSON.
 */
export function typeConflicts(
  types: readonly EntityTypeDefinition[],
  others: readonly EntityTypeDefinition[],
): string[] {
  return types
    .filter((type) =>
      others.some(
        (other) =>
          other.id === type.id && other.version === type.version && !isDeepStrictEqual(other, type),
      ),
    )
    .map(
      (type) =>
        `Version ${type.version} of \`${type.id}\` differs from the one enrolled apps declare: a changed type needs a new version.`,
    );
}

/** Whether `next` declares a type `current` doesn't, or a newer version of one. */
export function bringsNewTypes(
  current: readonly EntityTypeDefinition[],
  next: readonly EntityTypeDefinition[],
): boolean {
  return next.some(
    (type) => !current.some((known) => known.id === type.id && known.version >= type.version),
  );
}

/**
 * The type and the types of its ancestors, nearest first: the types of the entities a share
 * reaching an entity of this type may be on. A type may be its own parent (a folder): it is
 * listed once.
 */
export function typeLineageOf(
  types: ReadonlyMap<string, EntityTypeDefinition>,
  type: EntityTypeDefinition,
): EntityTypeDefinition[] {
  const lineage = [type];
  let parent = type.parent ? types.get(type.parent) : undefined;
  while (parent && !lineage.some((known) => known.id === parent?.id)) {
    lineage.push(parent);
    parent = parent.parent ? types.get(parent.parent) : undefined;
  }
  return lineage;
}

export interface EntityTypeServiceOptions {
  appService: Pick<AppService, 'list'>;
  appGateway: Pick<AppGateway, 'fetchTemplate'>;
}

/** A kind's template, as the app serves it, and the file name it goes by. */
export interface KindTemplate extends AppTemplate {
  /** The last segment of the template's path (`document.docx`): its extension tells its format. */
  filename: string;
}

/** The entity types of the platform: those the enrolled apps declare, merged by version. */
export function createEntityTypeService({ appService, appGateway }: EntityTypeServiceOptions) {
  function list(): EntityTypeDefinition[] {
    // Manifests in force only: a pending update's types wait for an administrator.
    return mergeEntityTypes(appService.list().map((app) => app.types));
  }

  function get(typeId: string): EntityTypeDefinition {
    const type = list().find((candidate) => candidate.id === typeId);
    if (!type) throw new HTTPException(404, { message: `No entity type \`${typeId}\`.` });
    return type;
  }

  return {
    list,
    get,

    /** Every type, by id. */
    byId(): Map<string, EntityTypeDefinition> {
      return new Map(list().map((type) => [type.id, type]));
    },

    /**
     * Every enrolled app's handlers of the type's actions, in the apps' order: for each, the
     * kind it handles, the icon it gives that kind (`kinds`) and its handle page, both absolute.
     */
    handlers(typeId: string): EntityHandler[] {
      const type = get(typeId);
      return appService.list().flatMap((app) => {
        const supported = app.kinds[type.id] ?? [];
        return Object.entries(app.handles[type.id] ?? {})
          .filter(([action]) => entityAction(type, action) !== undefined)
          .flatMap(([action, kinds]) => {
            const url = appEndpoint(
              app.url,
              fillPath(APP_PROTOCOL_PATHS.handle, { type: type.id, action }),
            );
            return kinds.flatMap((kind) => {
              // A manifest handles supported kinds only (`manifestProblems`).
              const icon = supported.find((candidate) => candidate.kind === kind)?.icon;
              return icon
                ? [
                    {
                      appId: app.id,
                      appName: app.name,
                      action,
                      kind,
                      iconUrl: appEndpoint(app.url, icon),
                      url,
                    },
                  ]
                : [];
            });
          });
      });
    },

    /**
     * Every enrolled app's supported kinds of the type, in the apps' order: their icons
     * (absolute), and whether new entities of the kind can start from the app's template. Kinds
     * the type no longer has are left out.
     */
    kinds(typeId: string): EntityKind[] {
      const type = get(typeId);
      return appService.list().flatMap((app) =>
        (app.kinds[type.id] ?? [])
          .filter(({ kind }) => type.kinds.includes(kind))
          .map(({ kind, icon, template }) => ({
            appId: app.id,
            appName: app.name,
            kind,
            iconUrl: appEndpoint(app.url, icon),
            hasTemplate: template !== undefined,
          })),
      );
    },

    /**
     * The template of a kind the app supports, fetched from the app (in `locale` when given):
     * a 404 when the app is not enrolled, doesn't support the kind or has no template of it.
     */
    async template(
      typeId: string,
      appId: string,
      kind: string,
      locale: Locale | undefined,
    ): Promise<KindTemplate> {
      const type = get(typeId);
      const app = appService.list().find(({ id }) => id === appId);
      const path = type.kinds.includes(kind)
        ? app?.kinds[type.id]?.find((candidate) => candidate.kind === kind)?.template
        : undefined;
      if (!app || path === undefined) {
        throw new HTTPException(404, { message: `No template of \`${kind}\` from \`${appId}\`.` });
      }
      const template = await appGateway.fetchTemplate(app.url, path, locale);
      return { ...template, filename: posix.basename(path) || 'template' };
    },
  };
}

export type EntityTypeService = ReturnType<typeof createEntityTypeService>;
