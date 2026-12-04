import {
    CreationOptional,
    DataTypes,
    InferAttributes,
    InferCreationAttributes,
    Model,
    NonAttribute,
} from "sequelize";
import { sequelize } from "../config/db.js";
import type { Publicacion } from "./publicacion.model.js";
import type { User } from "./user.model.js";

export const ESTADOS_INSCRIPCION = [
    "PENDIENTE",
    "INSCRIPTO",
    "EN_CURSO",
    "FINALIZADO",
    "RECHAZADO",
] as const;
export type EstadoInscripcion = (typeof ESTADOS_INSCRIPCION)[number];

export class InscripcionCapacitacion extends Model<
    InferAttributes<InscripcionCapacitacion>,
    InferCreationAttributes<InscripcionCapacitacion>
> {
    declare id: CreationOptional<number>;
    declare user_id: number;
    declare publicacion_id: number;
    declare estado: CreationOptional<EstadoInscripcion>;
    declare nombre_completo: CreationOptional<string | null>;
    declare edad: CreationOptional<number | null>;
    declare correo: CreationOptional<string | null>;
    declare dni: CreationOptional<string | null>;
    declare observaciones: CreationOptional<string | null>;
    declare createdAt: CreationOptional<Date>;
    declare updatedAt: CreationOptional<Date>;

    declare Participante?: NonAttribute<User>;
    declare Publicacion?: NonAttribute<Publicacion>;
}

InscripcionCapacitacion.init(
    {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
        user_id: { type: DataTypes.INTEGER, allowNull: false },
        publicacion_id: { type: DataTypes.INTEGER, allowNull: false },
        estado: {
            type: DataTypes.STRING(30),
            allowNull: false,
            defaultValue: "PENDIENTE",
        },
        nombre_completo: {
            type: DataTypes.STRING(150),
            allowNull: true,
            defaultValue: null,
        },
        edad: {
            type: DataTypes.INTEGER,
            allowNull: true,
            defaultValue: null,
        },
        correo: {
            type: DataTypes.STRING(160),
            allowNull: true,
            defaultValue: null,
        },
        dni: {
            type: DataTypes.STRING(20),
            allowNull: true,
            defaultValue: null,
        },
        observaciones: {
            type: DataTypes.STRING(255),
            allowNull: true,
            defaultValue: null,
        },
        createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    },
    {
        sequelize,
        modelName: "InscripcionCapacitacion",
        tableName: "InscripcionesCapacitaciones",
        timestamps: true,
        indexes: [
            {
                unique: true,
                fields: ["user_id", "publicacion_id"],
                name: "inscripcion_capacitacion_user_pub_unique",
            },
        ],
    },
);
