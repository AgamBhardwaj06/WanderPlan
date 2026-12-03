const path = require('path');
const bcrypt = require('bcryptjs');

const backendDir = path.resolve(__dirname, '../..');
const mongoose = require('mongoose');
const User = require(path.join(backendDir, 'src/models/User'));
const Trip = require(path.join(backendDir, 'src/models/Trip'));
const Activity = require(path.join(backendDir, 'src/models/Activity'));
const PackingItem = require(path.join(backendDir, 'src/models/PackingItem'));
const Invite = require(path.join(backendDir, 'src/models/Invite'));

const toStr = (v) => (v && v._id ? v._id.toString() : v ? v.toString() : '');

function createInMemoryStore() {
  const store = {
    users: [],
    trips: [],
    activities: [],
    packingItems: [],
    invites: []
  };

  function getCollection(name) {
    if (name === 'User') return store.users;
    if (name === 'Trip') return store.trips;
    if (name === 'Activity') return store.activities;
    if (name === 'PackingItem') return store.packingItems;
    if (name === 'Invite') return store.invites;
    throw new Error(`Unknown model: ${name}`);
  }

  function matchesCondition(actual, expected) {
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      if ('$gt' in expected) return new Date(actual) > new Date(expected.$gt);
      if ('$gte' in expected) return new Date(actual) >= new Date(expected.$gte);
      if ('$lt' in expected) return new Date(actual) < new Date(expected.$lt);
      if ('$lte' in expected) return new Date(actual) <= new Date(expected.$lte);
      if ('$in' in expected) return expected.$in.some((item) => toStr(item) === toStr(actual));
    }
    return toStr(actual) === toStr(expected);
  }

  function matchesQuery(doc, query) {
    for (const [k, v] of Object.entries(query || {})) {
      if (k === '$or') {
        if (!v.some((sub) => matchesQuery(doc, sub))) return false;
        continue;
      }
      if (k === 'collaborators.userId') {
        const found = (doc.collaborators || []).some((c) => toStr(c.userId) === toStr(v));
        if (!found) return false;
        continue;
      }
      if (!matchesCondition(doc[k], v)) return false;
    }
    return true;
  }

  class FakeDoc {
    constructor(data, modelName) {
      Object.assign(this, JSON.parse(JSON.stringify(data)));
      this._modelName = modelName;
      if (modelName === 'Trip' && this.startDate && this.endDate) {
        const diffTime = Math.abs(new Date(this.endDate) - new Date(this.startDate));
        this.totalDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1);
      }
    }
    toObject() {
      const out = { ...this };
      delete out._modelName;
      return out;
    }
    async populate(pathArg, selectFields) {
      if (pathArg === 'ownerId') {
        const u = store.users.find((x) => toStr(x._id) === toStr(this.ownerId));
        if (u) {
          const q = new FakeQuery(null, 'User');
          this.ownerId = q._applySelect(u, selectFields);
        }
      }
      return this;
    }
    async save() {
      const col = getCollection(this._modelName);
      const idx = col.findIndex((x) => toStr(x._id) === toStr(this._id));
      const plain = this.toObject();
      if (plain.ownerId && plain.ownerId._id) plain.ownerId = plain.ownerId._id;
      if (Array.isArray(plain.collaborators)) {
        plain.collaborators = plain.collaborators.map((c) => ({
          userId: c.userId && c.userId._id ? c.userId._id : c.userId,
          role: c.role
        }));
      }
      if (idx >= 0) col[idx] = plain;
      else col.push(plain);
      return this;
    }
    async matchPassword(pw) {
      return bcrypt.compare(pw, this.passwordHash);
    }
  }

  class FakeQuery {
    constructor(result, modelName) {
      this._result = result;
      this._modelName = modelName;
      this._select = null;
      this._populates = [];
      this._sort = null;
    }
    select(fields) {
      this._select = fields;
      return this;
    }
    populate(pathArg, selectFields) {
      this._populates.push({ pathArg, selectFields });
      return this;
    }
    sort(sortObj) {
      this._sort = sortObj;
      return this;
    }
    _applySelect(doc, selectStr) {
      if (!doc || !selectStr) return doc;
      const parts = selectStr.trim().split(/\s+/);
      const exclude = parts.every((p) => p.startsWith('-'));
      const includePlus = parts.every((p) => p.startsWith('+'));
      const obj = doc.toObject ? doc.toObject() : { ...doc };
      if (includePlus) return doc;
      if (exclude) {
        for (const p of parts) delete obj[p.slice(1)];
        return new FakeDoc(obj, this._modelName);
      }
      const out = { _id: doc._id };
      for (const p of parts) {
        if (obj[p] !== undefined) out[p] = obj[p];
      }
      return new FakeDoc(out, this._modelName);
    }
    _resolveDoc(doc) {
      if (!doc) return null;
      const clone = new FakeDoc(doc, this._modelName);
      for (const { pathArg, selectFields } of this._populates) {
        if (pathArg === 'ownerId') {
          const u = store.users.find((x) => toStr(x._id) === toStr(clone.ownerId));
          if (u) clone.ownerId = this._applySelect(u, selectFields);
        } else if (pathArg === 'collaborators.userId') {
          clone.collaborators = (clone.collaborators || []).map((c) => {
            const u = store.users.find((x) => toStr(x._id) === toStr(c.userId));
            return {
              ...c,
              userId: u ? this._applySelect(u, selectFields) : c.userId
            };
          });
        }
      }
      if (this._select) return this._applySelect(clone, this._select);
      return clone;
    }
    then(resolve, reject) {
      try {
        let res = this._result;
        if (Array.isArray(res)) {
          if (this._sort) {
            const entries = Object.entries(this._sort);
            res = [...res].sort((a, b) => {
              for (const [k, dir] of entries) {
                if (a[k] < b[k]) return -1 * dir;
                if (a[k] > b[k]) return 1 * dir;
              }
              return 0;
            });
          }
          res = res.map((d) => this._resolveDoc(d));
        } else {
          res = this._resolveDoc(res);
        }
        resolve(res);
      } catch (err) {
        reject(err);
      }
    }
  }

  function attachModelMocks(Model, modelName) {
    const col = () => getCollection(modelName);
    Model.find = (query = {}) => new FakeQuery(col().filter((d) => matchesQuery(d, query)), modelName);
    Model.findOne = (query = {}) => new FakeQuery(col().find((d) => matchesQuery(d, query)) || null, modelName);
    Model.findById = (id) => new FakeQuery(col().find((d) => toStr(d._id) === toStr(id)) || null, modelName);
    Model.create = async (payload) => {
      const instance = new Model(payload);
      await instance.validate();
      const plain = instance.toObject();
      plain._id = plain._id.toString();
      col().push(plain);
      return new FakeDoc(plain, modelName);
    };
    Model.findByIdAndUpdate = async (id, updates, opts = {}) => {
      const idx = col().findIndex((d) => toStr(d._id) === toStr(id));
      if (idx < 0) return null;
      const merged = { ...col()[idx], ...updates };
      if (opts.runValidators) {
        const instance = new Model(merged);
        await instance.validate();
      }
      col()[idx] = merged;
      return new FakeDoc(merged, modelName);
    };
    Model.findByIdAndDelete = async (id) => {
      const idx = col().findIndex((d) => toStr(d._id) === toStr(id));
      if (idx < 0) return null;
      const [removed] = col().splice(idx, 1);
      return new FakeDoc(removed, modelName);
    };
    Model.deleteMany = async (query = {}) => {
      const target = getCollection(modelName);
      const kept = target.filter((d) => !matchesQuery(d, query));
      target.length = 0;
      target.push(...kept);
      return { deletedCount: 0 };
    };
    Model.countDocuments = async (query = {}) => col().filter((d) => matchesQuery(d, query)).length;
    Model.bulkWrite = async (ops = []) => {
      const target = col();
      const snapshot = JSON.parse(JSON.stringify(target));
      try {
        for (const op of ops) {
          if (op.updateOne) {
            const { filter, update } = op.updateOne;
            const doc = target.find((d) => matchesQuery(d, filter));
            if (doc && update && update.$set) {
              Object.assign(doc, JSON.parse(JSON.stringify(update.$set)));
            }
          }
        }
        return { modifiedCount: ops.length };
      } catch (err) {
        target.length = 0;
        target.push(...snapshot);
        throw err;
      }
    };
    Model.aggregate = async (pipeline = []) => {
      const evalExpr = (doc, expr) => {
        if (typeof expr === 'string' && expr.startsWith('$')) {
          return doc[expr.slice(1)];
        }
        if (expr && typeof expr === 'object' && '$ifNull' in expr) {
          const [fieldExpr, fallback] = expr.$ifNull;
          const val = evalExpr(doc, fieldExpr);
          return val !== undefined && val !== null ? val : fallback;
        }
        return expr;
      };

      let docs = col().map((d) => ({ ...d }));
      for (const stage of pipeline) {
        if (stage.$match) {
          docs = docs.filter((d) => matchesQuery(d, stage.$match));
        } else if (stage.$group) {
          const idExpr = stage.$group._id;
          const groups = new Map();
          for (const d of docs) {
            const keyVal = idExpr === null ? null : evalExpr(d, idExpr);
            const mapKey = keyVal === null ? '__NULL__' : String(keyVal);
            if (!groups.has(mapKey)) {
              const init = { _id: keyVal };
              for (const [accKey, accSpec] of Object.entries(stage.$group)) {
                if (accKey === '_id') continue;
                if ('$sum' in accSpec) init[accKey] = 0;
                else if ('$push' in accSpec) init[accKey] = [];
              }
              groups.set(mapKey, init);
            }
            const g = groups.get(mapKey);
            for (const [accKey, accSpec] of Object.entries(stage.$group)) {
              if (accKey === '_id') continue;
              if ('$sum' in accSpec) {
                const add = accSpec.$sum === 1 ? 1 : Number(evalExpr(d, accSpec.$sum) || 0);
                g[accKey] += add;
              } else if ('$push' in accSpec) {
                const pushed = {};
                for (const [pk, pv] of Object.entries(accSpec.$push)) {
                  pushed[pk] = evalExpr(d, pv);
                }
                g[accKey].push(pushed);
              }
            }
          }
          docs = Array.from(groups.values());
        } else if (stage.$project) {
          docs = docs.map((d) => {
            const out = {};
            for (const [k, v] of Object.entries(stage.$project)) {
              if (k === '_id' && v === 0) continue;
              if (v === 1) out[k] = d[k];
              else if (typeof v === 'string' && v.startsWith('$')) out[k] = d[v.slice(1)];
            }
            return out;
          });
        }
      }
      return docs;
    };
  }

  mongoose.connect = async () => ({ connection: { host: 'memory-mock', name: 'trip_planner' } });
  attachModelMocks(User, 'User');
  attachModelMocks(Trip, 'Trip');
  attachModelMocks(Activity, 'Activity');
  attachModelMocks(PackingItem, 'PackingItem');
  attachModelMocks(Invite, 'Invite');

  return { store, toStr };
}

async function req(baseUrl, method, urlPath, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text };
}

module.exports = { createInMemoryStore, req };
