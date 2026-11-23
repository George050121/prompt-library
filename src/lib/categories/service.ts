import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { CATEGORY_COLORS, type CategoryColor } from "@/lib/category-colors";

import { DEFAULT_CATEGORIES } from "./defaults";
import type { CreateCategoryInput, UpdateCategoryInput } from "./schemas";

// Data access for categories. Like the prompt and folder services, every
// function takes the owner's user ID and only touches that user's categories,
// so another user's category is simply "not found".

export class CategoryNotFoundError extends Error {
  constructor() {
    super("Category not found.");
    this.name = "CategoryNotFoundError";
  }
}

/** A name that's already taken. */
export class CategoryNameTakenError extends Error {
  readonly field = "name";
  constructor(name: string) {
    super(`There’s already a category called “${name}”.`);
    this.name = "CategoryNameTakenError";
  }
}

export type CategoryDTO = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
};

/** A category with the number of prompts in it, leaving out the trash. */
export type CategoryWithCount = CategoryDTO & { promptCount: number };

const categorySelect = {
  id: true,
  name: true,
  color: true,
  sortOrder: true,
} satisfies Prisma.CategorySelect;

const order = [
  { sortOrder: "asc" },
  { name: "asc" },
] satisfies Prisma.CategoryOrderByWithRelationInput[];

type Tx = Prisma.TransactionClient;

/**
 * Runs `change` in a transaction with the owner's categories loaded, holding
 * a lock for them, so two changes can't both find a name free.
 */
async function changeCategories<T>(
  ownerId: string,
  change: (tx: Tx, categories: CategoryDTO[]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`categories:${ownerId}`}, 0))`;
    const categories = await tx.category.findMany({
      where: { ownerId },
      select: categorySelect,
    });
    return change(tx, categories);
  });
}

/** Category names are unique per user, and case doesn't matter. */
function assertNameFree(
  categories: CategoryDTO[],
  name: string,
  exceptId?: string,
) {
  const taken = categories.some(
    (category) =>
      category.id !== exceptId &&
      category.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new CategoryNameTakenError(name);
}

/** The first color no category uses yet, gray aside, or the least used one. */
export function nextColor(used: string[]): CategoryColor {
  const colors = CATEGORY_COLORS.filter((color) => color !== "gray");
  const count = (color: string) => used.filter((u) => u === color).length;
  return colors.reduce((best, color) =>
    count(color) < count(best) ? color : best,
  );
}

/** The owner's categories in order, with prompt counts. One query. */
export async function listCategories(
  ownerId: string,
): Promise<CategoryWithCount[]> {
  const rows = await prisma.category.findMany({
    where: { ownerId },
    orderBy: order,
    select: {
      ...categorySelect,
      _count: { select: { prompts: { where: { deletedAt: null } } } },
    },
  });
  return rows.map(({ _count, ...category }) => ({
    ...category,
    promptCount: _count.prompts,
  }));
}

/** One of the owner's categories, or null. */
export async function getCategory(
  ownerId: string,
  id: string,
): Promise<CategoryDTO | null> {
  return prisma.category.findFirst({
    where: { id, ownerId },
    select: categorySelect,
  });
}

/** Creates a category after the others. */
export async function createCategory(
  ownerId: string,
  input: CreateCategoryInput,
): Promise<CategoryDTO> {
  return changeCategories(ownerId, async (tx, categories) => {
    assertNameFree(categories, input.name);
    const last = Math.max(-1, ...categories.map((c) => c.sortOrder));
    return tx.category.create({
      data: {
        ownerId,
        name: input.name,
        color:
          input.color ??
          nextColor(categories.map((category) => category.color)),
        sortOrder: last + 1,
      },
      select: categorySelect,
    });
  });
}

/** Renames or recolors a category. Changing only the case of a name is fine. */
export async function updateCategory(
  ownerId: string,
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDTO> {
  return changeCategories(ownerId, async (tx, categories) => {
    if (!categories.some((category) => category.id === id)) {
      throw new CategoryNotFoundError();
    }
    if (input.name !== undefined) assertNameFree(categories, input.name, id);
    return tx.category.update({
      where: { id, ownerId },
      data: input,
      select: categorySelect,
    });
  });
}

/**
 * Deletes a category. Its prompts keep everything else and have no category;
 * the database clears it, so their "last updated" date doesn't change.
 * Returns how many prompts it was on, leaving out the trash.
 */
export async function deleteCategory(
  ownerId: string,
  id: string,
): Promise<{ prompts: number }> {
  return prisma.$transaction(async (tx) => {
    const category = await tx.category.findFirst({
      where: { id, ownerId },
      select: {
        _count: { select: { prompts: { where: { deletedAt: null } } } },
      },
    });
    if (!category) throw new CategoryNotFoundError();
    await tx.category.delete({ where: { id, ownerId } });
    return { prompts: category._count.prompts };
  });
}

/**
 * Gives a user the default categories, if they have none yet. Run when a user
 * signs up; safe to run again.
 */
export async function createDefaultCategories(ownerId: string): Promise<void> {
  await changeCategories(ownerId, async (tx, categories) => {
    if (categories.length > 0) return;
    await tx.category.createMany({
      data: DEFAULT_CATEGORIES.map((category, index) => ({
        ownerId,
        ...category,
        sortOrder: index,
      })),
    });
  });
}
