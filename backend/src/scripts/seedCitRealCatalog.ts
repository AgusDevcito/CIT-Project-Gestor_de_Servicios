import { Op } from "sequelize";
import { closeDB, initDB, sequelize } from "../config/db.js";
import { ROL } from "../constants/roles.js";
import { hashPassword } from "../helpers/password.js";
import {
    ArchivoPublicacion,
    InscripcionCapacitacion,
    Profile,
    Publicacion,
    ResenaServicio,
    Sector,
    Servicio,
    Solicitud,
    User,
} from "../models/index.js";
import { seedCatalogos } from "../services/catalogSeed.service.js";

interface SeedServicio {
    nombre: string;
    sectorCodigo: string;
    precio: number;
    descripcion: string;
    imagen: string;
}

interface SeedPublicacion {
    titulo: string;
    tipo_contenido: "capacitacion" | "jornada" | "inscripcion" | "noticia";
    sectorCodigo: string;
    contenido: string;
    imagen: string;
}

const SERVICIOS_REALES_CIT: SeedServicio[] = [
    {
        nombre: "Análisis Bromatológicos de Alimentos",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e3/Harvest_Straw_Bales_in_Schleswig-Holstein.jpg/960px-Harvest_Straw_Bales_in_Schleswig-Holstein.jpg",
        descripcion:
            "Materia Seca (MS), Proteína Bruta (PB), FDN, FDA, Materia Orgánica (MO), Extracto Etéreo (EE) y Materia Mineral (MM). Muestra: 300-500 g en bolsa limpia y rotulada. Plazo estimado: 5 a 10 días hábiles.",
    },
    {
        nombre: "Ensayos de Digestibilidad (in situ e in vitro)",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Cattle_feeding_on_silage_-_geograph.org.uk_-_6059561.jpg/960px-Cattle_feeding_on_silage_-_geograph.org.uk_-_6059561.jpg",
        descripcion:
            "Evaluación de digestibilidad in situ e in vitro de forrajes, silajes y alimentos para nutrición animal. Muestra representativa identificada y protegida de humedad. Plazo estimado: 7 a 12 días hábiles.",
    },
    {
        nombre: "Serología para Brucelosis (BPA y FPA)",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/Laboratory_pipettes.jpg/960px-Laboratory_pipettes.jpg",
        descripcion:
            "Prueba Tamiz (BPA) y Confirmatoria (FPA) por muestra en laboratorio habilitado SENASA LRS 0298. Muestra: suero refrigerado (4 °C) con acta de toma de muestras. Plazo estimado: 2 a 5 días hábiles.",
    },
    {
        nombre: "Enfermedades Venéreas Bovinas (Campylobacteriosis y Trichomoniasis)",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Nutrient_agar.jpg/960px-Nutrient_agar.jpg",
        descripcion:
            "Diagnóstico de Campylobacteriosis por Inmunofluorescencia Directa (IFD) y Trichomoniasis por cultivo. Muestra: raspaje prepucial en medio de transporte según protocolo. Plazo estimado: 5 a 7 días hábiles.",
    },
    {
        nombre: "Salud Equina: AIE (Coggins), Piroplasmosis y Tripanosomiasis",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0f/Horse_in_a_pasture_J1.jpg/960px-Horse_in_a_pasture_J1.jpg",
        descripcion:
            "Anemia Infecciosa Equina (Test de Coggins), Piroplasmosis/Babesiosis (extendido), Tripanosoma (Técnica de Woo) y ELISA T. evansi. Muestra: suero o sangre con anticoagulante refrigerada. Plazo: 2 a 5 días hábiles.",
    },
    {
        nombre: "Bioquímica Clínica Veterinaria y Hemograma",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/22/Tube_blood_banking.JPG/960px-Tube_blood_banking.JPG",
        descripcion:
            "Hemograma completo (EDTA), Perfil Hepático (GOT, GPT, FAL, Bilirrubina), Perfil Renal (Urea, Creatinina), Proteínas Totales/Albúmina, Calcio-Magnesio-Fósforo y Orina. Remitir refrigerado en 24 hs. Plazo: 1 a 3 días hábiles.",
    },
    {
        nombre: "Parasitología: Coprológico (HPG) y Cultivo de Larvas",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/Optical_Therapeutics_and_Medical_Nanophotonics_Laboratory_%285425575177%29.jpg/960px-Optical_Therapeutics_and_Medical_Nanophotonics_Laboratory_%285425575177%29.jpg",
        descripcion:
            "Coprológico Cuantitativo (HPG), coprocultivo de larvas gastrointestinales, tenias, Fasciola hepática, vermes broncopulmonares (Baermann) y larvas en pasto. Muestra fecal fresca refrigerada (no congelar). Plazo: 2 a 5 días hábiles.",
    },
    {
        nombre: "Complejo Tristeza Bovina y Diagnóstico de Tripanosoma",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/32/CSIRO_ScienceImage_10444_Brahman_cattle_grazing_in_the_Burdekin_River_catchment_area.jpg/960px-CSIRO_ScienceImage_10444_Brahman_cattle_grazing_in_the_Burdekin_River_catchment_area.jpg",
        descripcion:
            "Anaplasmosis y Babesiosis en extendido de sangre/frotis, ELISA Ac (derivación) y Tripanosoma (Técnica de Woo con sangre con anticoagulante, frotis e inoculación). Remitir refrigerado. Plazo: 1 a 3 días hábiles.",
    },
    {
        nombre: "Bioensayos Garrapaticidas, Baños de Inmersión y Ectoparásitos",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://commons.wikimedia.org/wiki/Special:FilePath/Garrapata_com%C3%BAn_(Ixodes_ricinus),_Hartelholz,_M%C3%BAnich,_Alemania,_2020-06-11,_DD_16-29_FS.jpg?width=800",
        descripcion:
            "Bioensayos de resistencia garrapaticida a campo, dosaje de droga en baños de inmersión, ectoparásitos, raspado de piel (canino/ovino/equino), filariasis y triquinosis. Garrapatas vivas en frasco ventilado. Plazo: 5 a 15 días hábiles.",
    },
    {
        nombre: "Derivaciones Especiales: Rabia y Síndrome de la Vaca Vacía",
        sectorCodigo: "GANADERO",
        precio: 0,
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/National_Lab_Week_130410-F-TT327-015.jpg/960px-National_Lab_Week_130410-F-TT327-015.jpg",
        descripcion:
            "Acondicionamiento y derivación para Rabia y Síndrome de la Vaca Vacía (Brucelosis, Campy, Tricho, IBR, BVD, Neospora y Leptospirosis). Coordinar protocolo y cadena de frío previamente. Sujeto a costo de transporte.",
    },
];

const PUBLICACIONES_REALES_CIT: SeedPublicacion[] = [
    {
        titulo: "Curso GIS Nivel Básico — Google Earth Engine",
        tipo_contenido: "capacitacion",
        sectorCodigo: "AGRICOLA",
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/Sudan_agriculture_Landsat.jpg/960px-Sudan_agriculture_Landsat.jpg",
        contenido:
            "Aprendé a analizar el territorio con datos satelitales utilizando Google Earth Engine.\n\n" +
            "• Inicio: 27/06 · Duración: 4 clases sincrónicas (sábados, 4 semanas consecutivas, de 10:00 a 12:00 hs).\n" +
            "• Modalidad: 100% online en vivo · Cupos limitados · Valor de referencia: $250.000.\n" +
            "• Docentes: Ing. Zoot. Iván Filip (MSc. Ph.D.) e Ing. Zoot. Gabriel Olmedo.\n" +
            "• Destinatarios: profesionales y estudiantes agropecuarios, ambiente y recursos naturales, y público interesado en GIS.\n" +
            "• Temario: Introducción a Google Earth Engine y computación en la nube, JavaScript para Earth Engine, mosaicos y composiciones temporales, índices espectrales, series temporales, clasificación de imágenes y aplicaciones prácticas en agricultura, recursos naturales, monitoreo ambiental, incendios forestales y recursos hídricos.",
    },
    {
        titulo: "Jornada de Brucelosis: Carga del Acta de Toma de Muestras en SIGATM",
        tipo_contenido: "jornada",
        sectorCodigo: "GANADERO",
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/AshtonCow.jpg/960px-AshtonCow.jpg",
        contenido:
            "Jornada práctica orientada a veterinarios y personal vinculado al saneamiento ganadero para la carga correcta del acta de toma de muestras en el sistema SIGATM.\n\n" +
            "• Fecha y horario: Jueves 19 de febrero de 2026 — 19:00 hs.\n" +
            "• Lugar: CIT Formosa (Villa del Carmen, Ruta Nac. N° 11 Km 1164).\n" +
            "• Modalidad: Presencial.\n" +
            "• Disertantes: Médicos Veterinarios de SENASA.\n" +
            "• Requisito opcional: llevar notebook para realizar la práctica en vivo.",
    },
    {
        titulo: "Curso Virtual: Manejo de Rodeos de Cría Vacuna",
        tipo_contenido: "capacitacion",
        sectorCodigo: "GANADERO",
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Beef_cattle_on_rough_pasture_-_geograph.org.uk_-_7332124.jpg/960px-Beef_cattle_on_rough_pasture_-_geograph.org.uk_-_7332124.jpg",
        contenido:
            "Curso virtual interinstitucional (CIT Formosa / FRN-UNaF, INTA Balcarce y Facultad de Ciencias Agrarias UNMdP) para proveer las bases del manejo de un rodeo de cría vacuna.\n\n" +
            "• Fechas y horarios: 6, 13 y 19 de noviembre — de 9:00 a 12:00 hs y de 13:00 a 16:00 hs (3 encuentros).\n" +
            "• Modalidad: Virtual · Arancel de referencia: $35.000.\n" +
            "• Coordinadores: Ing. Agr. (Dra.) Guadalupe Continanza (INTA) y Méd. Vet. (Dr.) Ignacio Gual (UNMdP).\n" +
            "• Disertantes: especialistas de INTA, FCA y el Ing. Zoot. (Dr.) Iván Filip (CIT Formosa / FRN-UNaF).\n" +
            "• Temario: Bases para el manejo de un rodeo de cría, pilares claves de manejo y uso/aplicación de modelos de simulación en sistemas de cría vacuna.",
    },
    {
        titulo: "Disertación Online: Ganadería de Precisión con Terratio",
        tipo_contenido: "jornada",
        sectorCodigo: "GANADERO",
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/College_of_Agriculture_Pune_%28Drone_view%29.jpg/960px-College_of_Agriculture_Pune_%28Drone_view%29.jpg",
        contenido:
            "¿Tu campo está produciendo todo lo que podría? Charla técnica sobre herramientas digitales y ganadería de precisión aplicada a la gestión forrajera y productiva.\n\n" +
            "• Fecha y horario: Miércoles 18 de marzo — 19:00 hs.\n" +
            "• Modalidad: Online en vivo (Google Meet).\n" +
            "• Disertantes: Ing. Zoot. Iván Filip y Méd. Vet. Diego Figueroa.\n" +
            "• Auspician: CIT Formosa (CONICET · UNaF · Gobierno de Formosa), INTA, Sáenz Peña Regenera y Club Amigos del PRV.",
    },
    {
        titulo: "Jornada de Actualización: Avances en Parasitología Bovina",
        tipo_contenido: "jornada",
        sectorCodigo: "GANADERO",
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/52/Scientist_working_in_laboratory_%282%29.jpg/960px-Scientist_working_in_laboratory_%282%29.jpg",
        contenido:
            "Jornada de actualización en Medicina Veterinaria organizada por el CIT Formosa junto a la Academia Nacional de Agronomía y Veterinaria y la Secretaría de Ciencia y Tecnología.\n\n" +
            "• Fechas y horario: Jueves 7 y Viernes 8 de agosto — 8:30 hs.\n" +
            "• Lugar: CIT Formosa (Villa del Carmen, Ruta Nac. N° 11 Km 1164).\n" +
            "• Modalidad: Presencial.\n" +
            "• Objetivo: espacio de formación, intercambio y fortalecimiento técnico-profesional vinculado a la sanidad y producción animal en la provincia de Formosa.",
    },
    {
        titulo: "Jornadas Ganaderas: Trazabilidad y Pastoreo",
        tipo_contenido: "jornada",
        sectorCodigo: "GANADERO",
        imagen: "https://upload.wikimedia.org/wikipedia/commons/2/25/Brahman_cow_%26_calf.jpg",
        contenido:
            "Jornada teórico-práctica con entrega de certificado dirigida a productores ganaderos, profesionales y estudiantes de Ciencias Agropecuarias.\n\n" +
            "• Fecha y horario: Lunes 11 de noviembre — de 8:00 a 16:00 hs.\n" +
            "• Lugar: Villa del Carmen, Ruta Nac. N° 11 Km 1164 (CIT Formosa).\n" +
            "• Modalidad: Presencial con talleres a campo.\n" +
            "• Programa: Caravana y pesaje electrónico (IDENTAG), Identificación por microchip en equinos (SENASA), Nociones de pastoreo regenerativo, Sensores remotos en la gestión del pastoreo (CIT Formosa), Alambrados eléctricos (Datamars Livestock) y talleres prácticos a campo.",
    },
    {
        titulo: "Curso Gratuito de Acreditación: Garrapatas — Inspección y Despacho de Tropas",
        tipo_contenido: "inscripcion",
        sectorCodigo: "GANADERO",
        imagen: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Cattle_in_corrals_on_ranch%2C_Beaverhead_County1a35024v.jpg/960px-Cattle_in_corrals_on_ranch%2C_Beaverhead_County1a35024v.jpg",
        contenido:
            "Curso gratuito de acreditación destinado a veterinarios matriculados de la provincia de Formosa (cupo limitado: 50 participantes).\n\n" +
            "• Fecha: Viernes 22 de noviembre.\n" +
            "• Lugar: Parte teórica en CIT Formosa (Ruta Nac. N° 11 Km 1164, Formosa Capital); parte práctica en Establecimiento Don Enrique (Ruta 11 Km 1115, frente a la entrada de Yataí).\n" +
            "• Modalidad: Presencial (teórico + práctico a campo).\n" +
            "• Organizan: CIT Formosa, SENASA y Consejo Profesional de Médicos Veterinarios de Formosa.",
    },
];

const limpiarRegistrosDePrueba = async (): Promise<void> => {
    // 1. Limpiar publicaciones de prueba (contienen timestamps de 13 dígitos o "Borrador Interno CIT")
    const pubTest = await Publicacion.findAll({
        where: {
            [Op.or]: [
                { titulo: { [Op.iRegexp]: "17[0-9]{11}" } },
                { titulo: { [Op.iLike]: "Borrador Interno CIT%" } },
            ],
        },
    });
    const pubIds = pubTest.map((p) => p.id);
    if (pubIds.length > 0) {
        await InscripcionCapacitacion.destroy({ where: { publicacion_id: pubIds } });
        await ArchivoPublicacion.destroy({ where: { publicacion_id: pubIds } });
        await Publicacion.destroy({ where: { id: pubIds } });
        console.log(`Eliminadas ${pubIds.length} publicaciones de prueba.`);
    }

    // 2. Limpiar servicios de prueba (contienen timestamps de 13 dígitos)
    const srvTest = await Servicio.findAll({
        where: {
            servicio_nombre: { [Op.iRegexp]: "17[0-9]{11}" },
        },
    });
    const srvIds = srvTest.map((s) => s.id);
    if (srvIds.length > 0) {
        await ResenaServicio.destroy({ where: { servicio_id: srvIds } });
        await Solicitud.destroy({ where: { servicio_id: srvIds } });
        await Servicio.destroy({ where: { id: srvIds } });
        console.log(`Eliminados ${srvIds.length} servicios de prueba.`);
    }
};

const ensureCitInstitutionalUser = async (): Promise<User> => {
    const existing = await User.findOne({
        where: {
            [Op.or]: [{ username: "cit.formosa" }, { email: "info.citfsa@gmail.com" }],
        },
    });
    if (existing) return existing;

    const passwordHash = await hashPassword("CitFormosa2026!");
    const user = await User.create({
        username: "cit.formosa",
        email: "info.citfsa@gmail.com",
        password: passwordHash,
        role: ROL.CIT,
        isActive: true,
    });
    await Profile.create({
        user_id: user.id,
        first_name: "CIT",
        last_name: "Formosa",
        localidad: "Formosa Capital (Villa del Carmen)",
    });
    console.log("Creado usuario institucional cit.formosa (info.citfsa@gmail.com).");
    return user;
};

const run = async (): Promise<void> => {
    try {
        await initDB();
        await seedCatalogos();
        await limpiarRegistrosDePrueba();

        const citUser = await ensureCitInstitutionalUser();
        const sectores = await Sector.findAll();
        const sectorMap = new Map(sectores.map((s) => [s.codigo.toUpperCase(), s.id]));
        const fallbackSectorId = sectores[0]?.id;

        if (!fallbackSectorId) {
            throw new Error("No existen sectores cargados en la base de datos.");
        }

        let serviciosCreados = 0;
        let serviciosActualizados = 0;
        for (const srv of SERVICIOS_REALES_CIT) {
            const exists = await Servicio.findOne({ where: { servicio_nombre: srv.nombre } });
            if (exists) {
                if (!exists.servicio_img && srv.imagen) {
                    await exists.update({ servicio_img: srv.imagen });
                    serviciosActualizados++;
                }
                continue;
            }

            await Servicio.create({
                servicio_nombre: srv.nombre,
                servicio_description: srv.descripcion,
                servicio_img: srv.imagen,
                servicio_precio: srv.precio,
                sector_id: sectorMap.get(srv.sectorCodigo) ?? fallbackSectorId,
                proveedor_id: citUser.id,
            });
            serviciosCreados++;
        }

        let publicacionesCreadas = 0;
        let portadasAsignadas = 0;
        for (const pub of PUBLICACIONES_REALES_CIT) {
            let record = await Publicacion.findOne({ where: { titulo: pub.titulo } });
            if (!record) {
                record = await Publicacion.create({
                    titulo: pub.titulo,
                    contenido: pub.contenido,
                    tipo_contenido: pub.tipo_contenido,
                    sector_id: sectorMap.get(pub.sectorCodigo) ?? fallbackSectorId,
                    author_id: citUser.id,
                    publicado: true,
                });
                publicacionesCreadas++;
            }

            const existingImg = await ArchivoPublicacion.findOne({
                where: { publicacion_id: record.id, tipo: "imagen" },
            });
            if (!existingImg && pub.imagen) {
                await ArchivoPublicacion.create({
                    publicacion_id: record.id,
                    tipo: "imagen",
                    archivo_url: pub.imagen,
                    archivo_nombre: pub.titulo.slice(0, 120),
                    orden: 0,
                });
                portadasAsignadas++;
            }
        }

        console.log(
            `Catálogo real CIT sincronizado: ${serviciosCreados} servicios creados, ${serviciosActualizados} imágenes de servicios asignadas, ${publicacionesCreadas} publicaciones creadas, ${portadasAsignadas} portadas de cursos asignadas.`,
        );
        await sequelize.close();
    } catch (error) {
        console.error("Error ejecutando seedCitRealCatalog:", error);
        await closeDB().catch(() => {});
        process.exit(1);
    }
};

void run();
