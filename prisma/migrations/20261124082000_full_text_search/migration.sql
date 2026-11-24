-- Full-text search across prompts (PRO-25).

-- AlterTable
ALTER TABLE "Prompt" ADD COLUMN "searchVector" tsvector;

-- CreateIndex
CREATE INDEX "Prompt_searchVector_idx" ON "Prompt" USING GIN ("searchVector");

-- Added by hand (Prisma's schema language can't express these):
--
-- "searchVector" holds a prompt's words for search: its title, its tags' names,
-- its description and its body. Triggers keep it up to date, so a write from
-- anywhere (the app, raw SQL, a cascade) is searchable at once. It isn't a
-- generated column because the tag names live in other tables.
--
-- Each text is indexed twice: with the english config, so "emails" finds
-- "email", and with the simple config (each word as written, lowercased), so a
-- word that's still being typed finds it as a prefix: "runn" finds "running",
-- whose english stem is only "run". Weights rank title matches first (A), then
-- tags and the description (B), then the body (C).

CREATE FUNCTION prompt_search_words(doc text, weight "char") RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$
    SELECT setweight(
      to_tsvector('english', coalesce(doc, '')) || to_tsvector('simple', coalesce(doc, '')),
      weight
    )
  $$;

CREATE FUNCTION prompt_search_vector(prompt_id text, title text, description text, body text)
  RETURNS tsvector
  LANGUAGE sql STABLE
  AS $$
    SELECT prompt_search_words(title, 'A')
      || prompt_search_words(
        (SELECT string_agg(t."name", ' ' ORDER BY t."name")
         FROM "PromptTag" pt JOIN "Tag" t ON t."id" = pt."tagId"
         WHERE pt."promptId" = prompt_id),
        'B')
      || prompt_search_words(description, 'B')
      || prompt_search_words(body, 'C')
  $$;

CREATE FUNCTION refresh_prompt_search(prompt_ids text[]) RETURNS void
  LANGUAGE sql
  AS $$
    UPDATE "Prompt"
    SET "searchVector" = prompt_search_vector("id", "title", "description", "body")
    WHERE "id" = ANY(prompt_ids)
  $$;

-- A prompt's own text: when it's created, and when its title, description or
-- body change. (Its tags are added after it's created; see below.)
CREATE FUNCTION prompt_search_before_write() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
    BEGIN
      NEW."searchVector" := prompt_search_vector(NEW."id", NEW."title", NEW."description", NEW."body");
      RETURN NEW;
    END
  $$;

CREATE TRIGGER "Prompt_search_write"
  BEFORE INSERT OR UPDATE OF "title", "description", "body" ON "Prompt"
  FOR EACH ROW EXECUTE FUNCTION prompt_search_before_write();

-- A prompt's tags: once per statement, for every prompt that gained or lost a
-- tag. That includes deleting or merging a tag, which removes it from its
-- prompts by cascade.
CREATE FUNCTION prompt_tag_search_after_change() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
    BEGIN
      IF TG_OP IN ('INSERT', 'UPDATE') THEN
        PERFORM refresh_prompt_search(ARRAY(SELECT DISTINCT "promptId" FROM new_rows));
      END IF;
      IF TG_OP IN ('UPDATE', 'DELETE') THEN
        PERFORM refresh_prompt_search(ARRAY(SELECT DISTINCT "promptId" FROM old_rows));
      END IF;
      RETURN NULL;
    END
  $$;

CREATE TRIGGER "PromptTag_search_insert"
  AFTER INSERT ON "PromptTag"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION prompt_tag_search_after_change();

CREATE TRIGGER "PromptTag_search_update"
  AFTER UPDATE ON "PromptTag"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION prompt_tag_search_after_change();

CREATE TRIGGER "PromptTag_search_delete"
  AFTER DELETE ON "PromptTag"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION prompt_tag_search_after_change();

-- A renamed tag: every prompt that has it.
CREATE FUNCTION tag_search_after_rename() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
    BEGIN
      PERFORM refresh_prompt_search(
        ARRAY(SELECT "promptId" FROM "PromptTag" WHERE "tagId" = NEW."id"));
      RETURN NULL;
    END
  $$;

CREATE TRIGGER "Tag_search_rename"
  AFTER UPDATE OF "name" ON "Tag"
  FOR EACH ROW
  WHEN (OLD."name" IS DISTINCT FROM NEW."name")
  EXECUTE FUNCTION tag_search_after_rename();

-- The prompts that already exist.
UPDATE "Prompt"
SET "searchVector" = prompt_search_vector("id", "title", "description", "body");
