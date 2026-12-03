'use strict';
// Membuat schema.sql dari definisi tabel di db.js (npm run schema)
const { SCHEMA } = require('./schema');
const name = process.env.DB_NAME || 'smartlab';
console.log('CREATE DATABASE IF NOT EXISTS `' + name + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;');
console.log('USE `' + name + '`;\n');
console.log(SCHEMA.join(';\n\n') + ';');
