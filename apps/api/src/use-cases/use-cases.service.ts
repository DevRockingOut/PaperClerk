import { HttpStatus, Injectable, type OnModuleInit } from "@nestjs/common";
import type { UseCase } from "@paperclerk/core";
import { loadUseCases } from "@paperclerk/usecases";
import { ApiError } from "../errors";

/** The use cases found in `usecases/`, loaded once at startup. */
@Injectable()
export class UseCasesService implements OnModuleInit {
  private useCases: UseCase[] = [];

  async onModuleInit(): Promise<void> {
    this.useCases = await loadUseCases();
  }

  list(): UseCase[] {
    return this.useCases;
  }

  find(name: string): UseCase | undefined {
    return this.useCases.find((useCase) => useCase.name === name);
  }

  /** For request input: an unknown name is the client's mistake. */
  require(name: string): UseCase {
    const useCase = this.find(name);
    if (!useCase) {
      const known = this.useCases.map((u) => u.name).join(", ");
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        "UNKNOWN_USE_CASE",
        `Unknown use case "${name}". Available: ${known}`,
      );
    }
    return useCase;
  }
}
