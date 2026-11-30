// node src/coach/importClients.test.mjs
import assert from 'node:assert/strict'
import { parseCsv, readClients } from './importClients.js'

// Quoted cells with commas, doubled quotes and a line break inside
assert.deepEqual(parseCsv('Name,Note\n"Smith, Jo","said ""hi""\nthen left"\n'), [['Name', 'Note'], ['Smith, Jo', 'said "hi"\nthen left']])
// Semicolons (European Excel), Windows line ends, a BOM
assert.deepEqual(parseCsv('﻿Name;Email\r\nJo;jo@x.com\r\n'), [['Name', 'Email'], ['Jo', 'jo@x.com']])

// Trainerize-style export: first and last name, email address, mobile
const t = readClients('First Name,Last Name,Email Address,Mobile Phone,Status\nJane,Carter,Jane@Example.com,0400 111 222,Active\nTom,Nguyen,,0400 333 444,Active\n,,,,\n')
assert.equal(t.rows.length, 2)
assert.deepEqual(t.rows[0], { full_name: 'Jane Carter', email: 'jane@example.com', phone: '0400 111 222', goal: null, problem: null })
assert.equal(t.rows[1].email, null)
assert.equal(t.rows[1].problem, null)

// Already a client, listed twice, bad email, no name
const r = readClients('Name,Email\nA One,a@x.com\nB Two,b@x.com\nB Again,b@x.com\nC Three,not-an-email\n,d@x.com\n', [{ email: 'A@x.com' }])
assert.deepEqual(r.rows.map((x) => x.problem), ['Already one of your clients', null, 'Listed twice', "Email doesn't look right", 'No name'])

// No name column at all
assert.ok(readClients('Email,Phone\na@x.com,1\n').error)
assert.ok(readClients('Name\n').error)

console.log('importClients: all good')
