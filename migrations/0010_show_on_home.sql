-- Published photos can be kept off the home page while still appearing in their series.
ALTER TABLE photos ADD COLUMN show_on_home INTEGER NOT NULL DEFAULT 1;
