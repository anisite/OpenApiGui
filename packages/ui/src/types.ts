import type { MessageKey } from './i18n';

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Rec = Record<string, string>;

/** Sous-ensemble de JSON Schema / OpenAPI Schema Object (3.0, 3.1 et 3.2). */
export type Schema = {
  $ref?: string;
  type?: string | string[];
  format?: string;
  enum?: Json[];
  const?: Json;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  additionalProperties?: boolean | Schema;
  allOf?: Schema[];
  oneOf?: Schema[];
  anyOf?: Schema[];
  nullable?: boolean;
  default?: Json;
  example?: Json;
  examples?: Json[];
  description?: string;
  title?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  readOnly?: boolean;
  writeOnly?: boolean;
  deprecated?: boolean;
};

export type ParamIn = 'path' | 'query' | 'header' | 'cookie' | 'querystring';

export interface Parameter {
  name: string;
  in: ParamIn;
  required: boolean;
  description?: string;
  deprecated?: boolean;
  schema?: Schema;
  example?: Json;
}

export interface NamedExample {
  name: string;
  summary?: string;
  value: Json;
}

export type BodyKind = 'json' | 'form' | 'multipart' | 'text' | 'binary' | 'other';

export interface Body {
  mediaType: string;
  kind: BodyKind;
  schema?: Schema;
  required: boolean;
  description?: string;
  examples: NamedExample[];
}

export interface SecurityScheme {
  id: string;
  type: 'apiKey' | 'http' | 'oauth2' | 'openIdConnect' | 'mutualTLS' | string;
  name?: string;
  in?: 'header' | 'query' | 'cookie';
  scheme?: string;
  description?: string;
}

export interface ResponseInfo {
  status: string;
  description?: string;
}

export interface Operation {
  /** "POST /customers" : identifiant stable utilisé partout (cas, brouillons). */
  id: string;
  method: string;
  path: string;
  tag: string;
  summary?: string;
  description?: string;
  operationId?: string;
  deprecated?: boolean;
  parameters: Parameter[];
  body?: Body;
  responses: ResponseInfo[];
  /** Identifiants des schémas de sécurité requis (union des alternatives). */
  security: string[];
}

export interface TagInfo {
  name: string;
  summary?: string;
  description?: string;
  parent?: string;
}

/** Ce que le spec dit de lui-même (objet `info`). Les adresses sont filtrées : http(s) et mailto seulement. */
export interface SpecInfo {
  title: string;
  version: string;
  openapi: string;
  description?: string;
  contact?: { name?: string; url?: string; email?: string };
  license?: { name?: string; url?: string; identifier?: string };
  termsOfService?: string;
  externalDocs?: { url?: string; description?: string };
  servers: string[];
}

export interface ApiSpec {
  title: string;
  version: string;
  openapi: string;
  description?: string;
  contact?: SpecInfo['contact'];
  license?: SpecInfo['license'];
  termsOfService?: string;
  externalDocs?: SpecInfo['externalDocs'];
  servers: string[];
  tags: TagInfo[];
  operations: Operation[];
  securitySchemes: SecurityScheme[];
}

export interface CaseDef {
  id: string;
  name: string;
  description?: string;
  source: 'spec' | 'generated' | 'markdown' | 'local';
  /** Fichier markdown d'origine (source "markdown"). */
  file?: string;
  body?: Json;
  query?: Rec;
  path?: Rec;
  headers?: Rec;
  /** Erreur de lecture (bloc JSON invalide, etc.) : le cas reste visible. Texte dans la langue du moment de la lecture. */
  error?: string;
  /** Clé et paramètres du message d'erreur : l'affichage le retraduit si la langue change après la lecture. */
  errorKey?: MessageKey;
  errorParams?: Record<string, string | number>;
}

export interface Issue {
  path: string;
  message: string;
}
