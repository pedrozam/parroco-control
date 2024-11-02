const express = require('express');

const passport =require('passport')
const router = express.Router();
const {
    obtenerMenusPrincipal
} = require ('../controllers/principal.controller')



router.get(
    '/obtenerMenusPrincipal',
    obtenerMenusPrincipal
);




module.exports = router;
