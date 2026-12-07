const express = require('express');
const router = express.Router();

const projectsRouter = require('./projects');
const formsRouter = require('./forms');
const submissionsRouter = require('./submissions');

router.use('/', projectsRouter);
router.use('/', formsRouter);
router.use('/', submissionsRouter);

module.exports = router;
