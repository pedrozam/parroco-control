const express = require('express');
const dotenv = require('dotenv');
//const verifyToken = require('./middlewares/verifyToken')
const path = require('path');



const testRoutes = require ('./app/routes/test.routes')


const workflowRoutes= require ("./app/routes/workflow.routes")
const parametricasRoutes= require ("./app/routes/parametricas.routes")
const comunRoutes = require("./app/routes/comun.routes")
const authRoutes= require ("./app/routes/auth.routes")
const personaRoutes = require("./app/routes/comun_personas.routes")
const familiaRoutes = require("./app/routes/comun_familiar.routes")
const juzgadoRoutes = require("./app/routes/comun_juzgados.routes")
const formularioRoutes = require("./app/routes/comun_formulario.routes")
const documentosRoutes=require("./app/routes/documentos.routes")
const paginaPrincipalRoutes=require("./app/routes/pagina_principal.routes")

const cors = require("cors")

// Create a new Express app
const app = express();

dotenv.config(); 
const port = process.env.PORT || 3000;
const uri = process.env.URI || 'http://localhost';


// Configure middleware
// middleware to parse request bodies as JSON

app.use('/public', express.static(path.join(__dirname, 'app', 'public')));
app.use(express.json());

app.use(cors({
  origin: `*`, // Specify the allowed origin
  methods: 'GET,POST', // Specify the allowed HTTP methods
  allowedHeaders: 'Content-Type,Authorization', // Specify the allowed headers
}));


require('./utils/auth');

// Define routes
app.use('/api',testRoutes);
app.use('/api/comun',comunRoutes);
app.use('/api/workflow',workflowRoutes);
app.use('/api/parametricas',parametricasRoutes);
app.use('/api/auth',authRoutes);
app.use('/api/persona',personaRoutes);
app.use('/api/familia',familiaRoutes);
app.use('/api/juzgados',juzgadoRoutes);
app.use('/api/formulario',formularioRoutes);
app.use('/api/documentos',documentosRoutes);
app.use('/api/principal', paginaPrincipalRoutes);



module.exports = app;

