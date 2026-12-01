import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post } from "@nestjs/common";
import type { DocumentDetailDto } from "../documents/document.dto";
import { parseInput } from "../errors";
import { reviewBody, ReviewsService } from "./reviews.service";

@Controller("documents/:id/review")
export class ReviewsController {
  constructor(@Inject(ReviewsService) private readonly reviews: ReviewsService) {}

  /** Returns the reviewed document in the same shape as GET /documents/:id. */
  @Post()
  @HttpCode(HttpStatus.OK)
  review(@Param("id") id: string, @Body() body: unknown): Promise<DocumentDetailDto> {
    return this.reviews.review(id, parseInput(reviewBody, body));
  }
}
