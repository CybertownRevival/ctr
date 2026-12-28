import { Knex } from 'knex';

const tableName = 'outlands_match';
const COLLATE = 'utf8mb4_unicode_ci';

export async function up(knex: Knex): Promise<void> {
  if (!await knex.schema.hasTable(tableName)) {
    await knex.schema.createTable(tableName, table => {
      console.log(`Creating ${tableName} table...`);
      table.collate(COLLATE);
      table.increments('id').primary();
      table.timestamps(false, true);
      table.string('mode', 16).notNullable().unique();
      table.integer('red_score').unsigned().notNullable().defaultTo(0);
      table.integer('blue_score').unsigned().notNullable().defaultTo(0);
      table.string('red_password').nullable();
      table.string('blue_password').nullable();
    });
    await knex(tableName).insert([{ mode: 'free' }, { mode: 'match' }]);
  }
  await knex('place')
    .where({ slug: 'outlands' })
    .update({ world_filename: 'vrml/outlands.wrl' });
}

export async function down(knex: Knex): Promise<void> {
  await knex('place')
    .where({ slug: 'outlands' })
    .update({ world_filename: 'vrml/ne_game.wrl' });
  await knex.schema.dropTableIfExists(tableName);
}
