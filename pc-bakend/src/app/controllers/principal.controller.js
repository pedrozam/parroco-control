const con = require('../../infraestructure/config/config');


const obtenerMenusPrincipal = async (req, res) => {
    const query = {
        text: `select * from workflow.f_obtener_lista_menu($1,$2) `,
        values:['2', 'ADMINISTRACION']
    };
    await con
        .query(query)
        .then((result) =>{
            //formateamos el resultado para que retorne solo Rows
            const resultado =  result.rows
            res.status(200).json({
                datos: resultado,
            })}
        )
        .catch((e) => res.status(500).json({ msg: 'Error:'+ e }))
}

module.exports = {
    obtenerMenusPrincipal
}