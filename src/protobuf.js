import path from 'node:path';
import protobuf from 'protobufjs';
import { config } from './config.js';

let cachedRoot = null;

export function getStartPackRoot() {
  if (cachedRoot) return cachedRoot;
  const root = new protobuf.Root();
  root.resolvePath = (_origin, target) => {
    if (path.isAbsolute(target)) return target;
    return path.resolve(config.rootDir, target);
  };
  root.loadSync([
    'docs/schemas/start-pack/Common.proto',
    'docs/schemas/start-pack/MetadataPack.proto',
    'docs/schemas/start-pack/DefaultUserAssets.proto',
    'docs/schemas/start-pack/PreFetchPack.proto'
  ]);
  root.resolveAll();
  cachedRoot = root;
  return cachedRoot;
}

function canonicalKey(key) {
  return String(key).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
}

function normalizeValueForField(field, value) {
  if (value === undefined || value === null) return undefined;
  if (field.map) {
    if (typeof value !== 'object' || Array.isArray(value)) return undefined;
    const out = {};
    for (const [mk, mv] of Object.entries(value)) {
      if (mv === undefined || mv === null) continue;
      out[mk] = field.resolvedType instanceof protobuf.Type ? normalizeForType(field.resolvedType, mv) : mv;
    }
    return out;
  }
  if (field.repeated) {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) =>
        field.resolvedType instanceof protobuf.Type ? normalizeForType(field.resolvedType, item) : item
      )
      .filter((item) => item !== undefined);
  }
  if (field.resolvedType instanceof protobuf.Type) {
    return typeof value === 'object' ? normalizeForType(field.resolvedType, value) : undefined;
  }
  return value;
}

function normalizeForType(type, payload) {
  if (!payload || typeof payload !== 'object') return {};
  const byCanonical = new Map();
  for (const [k, v] of Object.entries(payload)) {
    byCanonical.set(canonicalKey(k), v);
  }
  const out = {};
  for (const field of type.fieldsArray) {
    const rawVal = byCanonical.get(canonicalKey(field.name));
    if (rawVal === undefined || rawVal === null) continue;
    const normalized = normalizeValueForField(field, rawVal);
    if (normalized !== undefined) {
      out[field.name] = normalized;
    }
  }
  return out;
}

export function encodeStartPack(typeName, payload) {
  const root = getStartPackRoot();
  const Type = root.lookupType(typeName);
  const normalized = normalizeForType(Type, payload);
  const message = Type.fromObject(normalized);
  return Buffer.from(Type.encode(message).finish());
}

export function decodeStartPack(typeName, buffer) {
  const root = getStartPackRoot();
  const Type = root.lookupType(typeName);
  const msg = Type.decode(buffer);
  return Type.toObject(msg, { longs: Number, defaults: false });
}

export function wantsProtobuf(req) {
  const accept = (req.headers && req.headers.accept) || '';
  return accept.toLowerCase().includes('application/vnd.google.protobuf');
}

export function negotiateStartPackResponse(req, payload, protoTypeName) {
  if (wantsProtobuf(req)) {
    const rawBody = encodeStartPack(protoTypeName, payload);
    return {
      status: 200,
      rawBody,
      contentType: 'application/vnd.google.protobuf'
    };
  }
  return { status: 200, body: payload };
}
