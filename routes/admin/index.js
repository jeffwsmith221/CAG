// routes/admin/index.js — combines all admin API routes under /api/admin.
const express = require('express');
const router  = express.Router();

router.use('/auth',  require('./auth'));
router.use('/users', require('./users'));
router.use('/audit', require('./audit'));
router.use('/csv',   require('./csv'));
router.use('/',      require('./workflows'));
router.use('/fotmob', require('./fotmob'));
router.use('/players', require('./players'));
router.use('/',      require('./crud'));

module.exports = router;
