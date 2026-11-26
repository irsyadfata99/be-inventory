import type { Role } from "../generated/prisma/client.js";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AgentMachine {
  id: string;
  hostname: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      agentMachine?: AgentMachine;
    }
  }
}
