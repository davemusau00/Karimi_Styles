export type Scope = 'public' | 'owner' | 'client-enquiry' | 'client-order' | 'client-registration' | 'provider' | 'assigned-member';
export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
export type MinorKes = number;
export type IsoUtc = string;
export type NairobiDate = string;
export type Revision = number;
export type RecordId = string;

export interface PlannedRoute {
  id: string;
  method: Method;
  path: string;
  scope: Scope;
  feature: string;
}

export interface Identity {
  subject: string;
  scope: Scope;
  targetId?: RecordId;
  permissions?: readonly string[];
}

export interface ExtensionRequest<T = unknown> {
  request: Request;
  body: T;
  identity: Identity;
  params: Readonly<Record<string, string>>;
}

export type ExtensionHandler<T = unknown> = (context: ExtensionRequest<T>) => Response | Promise<Response>;
export type AuthorizeExtension = (
  route: PlannedRoute,
  params: Readonly<Record<string, string>>,
  request: Request,
) => Identity | null | Promise<Identity | null>;

export interface VersionedCommand {
  revision: Revision;
  commandId: string;
}

export interface ApprovalCommand extends VersionedCommand {
  decision: 'accept' | 'decline';
}

export interface HoldCommand extends VersionedCommand {
  startUtc: IsoUtc;
  durationMinutes: number;
  resourceIds: readonly RecordId[];
}

export interface FulfilmentCommand extends VersionedCommand {
  method: 'pickup' | 'delivery';
  status: 'ready' | 'dispatched' | 'fulfilled';
  reference?: string;
}
