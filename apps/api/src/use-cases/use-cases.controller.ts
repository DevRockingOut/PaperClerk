import { Controller, Get, Inject } from "@nestjs/common";
import { describeRules, type FieldSpec, type RuleInfo } from "@paperclerk/core";
import { UseCasesService } from "./use-cases.service";

export interface UseCaseDto {
  name: string;
  autoApproveAbove: number;
  fields: FieldSpec[];
  rules: RuleInfo[];
}

@Controller("use-cases")
export class UseCasesController {
  constructor(@Inject(UseCasesService) private readonly useCases: UseCasesService) {}

  @Get()
  list(): UseCaseDto[] {
    return this.useCases.list().map((useCase) => ({
      name: useCase.name,
      autoApproveAbove: useCase.autoApproveAbove,
      fields: useCase.fields,
      rules: describeRules(useCase),
    }));
  }
}
