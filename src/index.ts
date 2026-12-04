import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import {
  buildStampComment,
  buildTime,
  computeBuildHash,
  FIELD_ORDER,
  fnv1a8,
  readGitInfo,
  type FieldName,
  type StampFields,
} from '@jswork/build-stamp';

export type { FieldName };

export interface Options {
  /** Whitelist of fields to inject, in output order. Default: all six. */
  fields?: FieldName[];
  /** Master switch. Default true. */
  enable?: boolean;
  /** Inject during dev server. Default false. */
  enableInDev?: boolean;
}

const PLUGIN_NAME = 'vite-plugin-html-build-stamp';

const factory = (inOptions?: Options): Plugin => {
  const { fields = [...FIELD_ORDER], enable = true, enableInDev = false } = inOptions || {};
  let stampFields: StampFields = {};
  let started = false;

  const readPkg = (inRoot: string): { name?: string; version?: string } => {
    try {
      const raw = JSON.parse(readFileSync(`${inRoot}/package.json`, 'utf8'));
      return { name: raw.name, version: raw.version };
    } catch {
      return {};
    }
  };

  const initFields = (inRoot = process.cwd()) => {
    const pkg = readPkg(inRoot);
    // GitLikeEnv 只声明了用到的几个键，process.env 是索引签名，需要显式断言
    const env = process.env as unknown as Parameters<typeof readGitInfo>[0];
    const git = readGitInfo(env, inRoot);
    stampFields = {
      name: pkg.name ?? null,
      version: pkg.version ?? null,
      build_time: buildTime(),
      build_hash: null,
      git_commit: git.commit,
      git_branch: git.branch,
    };
  };

  const ensureFields = (inRoot?: string) => {
    if (inRoot || !started) {
      initFields(inRoot);
      started = true;
    }
  };

  /** 兜底指纹：bundle 里没有带 hash 的产物时，用字段内容自己算一个。 */
  const contentHash = (): string => {
    const used = fields.filter((field) => stampFields[field]);
    return fnv1a8(used.map((field) => `${field}:${stampFields[field]}`).join('|'));
  };

  return {
    name: PLUGIN_NAME,
    buildStart() {
      const env = this as unknown as { environment?: { config?: { root?: string } } };
      const root = env.environment?.config?.root || process.cwd();
      ensureFields(root);
    },
    generateBundle(_options, bundle) {
      ensureFields();
      // 产物名带 hash 时用它聚合，否则退回字段内容 hash（与 build-stamp 同一套规则）
      stampFields.build_hash = computeBuildHash(Object.keys(bundle), contentHash());
    },
    transformIndexHtml(html, ctx: { server?: unknown } = {}) {
      if (!enable) return html;

      // Dev detection: the hook context carries `server` only in the dev server.
      if (ctx?.server && !enableInDev) return html;

      ensureFields();
      if (!stampFields.build_hash) stampFields.build_hash = contentHash();

      // 白名单之外的一律置空，输出顺序交给 buildStampComment 保证
      const selected: StampFields = {};
      for (const name of FIELD_ORDER) selected[name] = fields.includes(name) ? stampFields[name] : null;

      const comment = buildStampComment(selected);
      if (!comment) return html;
      return `${comment}\n${html}`;
    },
  };
};

export default factory;