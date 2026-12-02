import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { CATEGORY_COLORS, type CategoryColor } from "@/lib/category-colors";
import { prisma } from "@/lib/db";
import {
  type Library,
  libraryFor,
  libraryOf,
  librarySelect,
  lockLibraries,
  ownLibrary,
  visibleTo,
} from "@/lib/library/scope";
import type { WorkspaceRef } from "@/lib/library/types";

import { DEFAULT_CATEGORIES } from "./defaults";
import type { CreateCategoryInput, UpdateCategoryInput } from "./schemas";

// Data access for categories. Like the prompt and folder services, every
// function takes the signed-in user's ID and only touches categories they can
// see: their own library's and their workspaces' (see
// src/lib/library/scope.ts). Any other category is simply "not found". Each
// library has its own categories.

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
 * Runs `change` in a transaction with a library's categories loaded, holding
 * a lock for them, so two changes can't both find a name free.
 */
async function changeCategories<T>(
  library: Library,
  change: (tx: Tx, categories: CategoryDTO[]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await lockLibraries(tx, "categories", library);
    const categories = await tx.category.findMany({
      where: library,
      select: categorySelect,
    });
    return change(tx, categories);
  });
}

/** The library of a category the user can see. */
async function libraryOfCategory(userId: string, id: string) {
  const category = await prisma.category.findFirst({
    where: { id, ...visibleTo(userId) },
    select: librarySelect,
  });
  if (!category) throw new CategoryNotFoundError();
  return libraryOf(category);
}

/** Category names are unique per library, and case doesn't matter. */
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

/**
 * A library's categories in order, with prompt counts: the user's own, or a
 * workspace's they're in. Throws WorkspaceNotFoundError otherwise.
 */
export async function listCategories(
  userId: string,
  workspaceId: string | null = null,
): Promise<CategoryWithCount[]> {
  const library = await libraryFor(userId, workspaceId);
  const rows = await prisma.category.findMany({
    where: library,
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

/** A category the user can see, with the workspace it's in, or null. */
export async function getCategory(
  userId: string,
  id: string,
): Promise<(CategoryDTO & { workspace: WorkspaceRef | null }) | null> {
  return prisma.category.findFirst({
    where: { id, ...visibleTo(userId) },
    select: {
      ...categorySelect,
      workspace: { select: { id: true, name: true } },
    },
  });
}

/**
 * Creates a category after the others, in the user's own library or in a
 * workspace's (`workspaceId`). Throws WorkspaceNotFoundError if they aren't
 * in the workspace.
 */
export async function createCategory(
  userId: string,
  input: CreateCategoryInput,
): Promise<CategoryDTO> {
  const library = await libraryFor(userId, input.workspaceId);
  return changeCategories(library, async (tx, categories) => {
    assertNameFree(categories, input.name);
    const last = Math.max(-1, ...categories.map((c) => c.sortOrder));
    return tx.category.create({
      data: {
        ...library,
        createdById: userId,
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
  userId: string,
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDTO> {
  const library = await libraryOfCategory(userId, id);
  return changeCategories(library, async (tx, categories) => {
    if (!categories.some((category) => category.id === id)) {
      throw new CategoryNotFoundError();
    }
    if (input.name !== undefined) assertNameFree(categories, input.name, id);
    return tx.category.update({
      where: { id },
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
  userId: string,
  id: string,
): Promise<{ prompts: number }> {
  return prisma.$transaction(async (tx) => {
    const category = await tx.category.findFirst({
      where: { id, ...visibleTo(userId) },
      select: {
        _count: { select: { prompts: { where: { deletedAt: null } } } },
      },
    });
    if (!category) throw new CategoryNotFoundError();
    await tx.category.delete({ where: { id } });
    return { prompts: category._count.prompts };
  });
}

/**
 * Gives a user's own library the default categories, if it has none yet. Run
 * when a user signs up; safe to run again. (A new workspace gets them in
 * createWorkspace.)
 */
export async function createDefaultCategories(userId: string): Promise<void> {
  const library = ownLibrary(userId);
  await changeCategories(library, async (tx, categories) => {
    if (categories.length > 0) return;
    await tx.category.createMany({
      data: DEFAULT_CATEGORIES.map((category, index) => ({
        ...library,
        createdById: userId,
        ...category,
        sortOrder: index,
      })),
    });
  });
}
