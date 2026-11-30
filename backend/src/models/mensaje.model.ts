import {
    CreationOptional,
    DataTypes,
    InferAttributes,
    InferCreationAttributes,
    Model,
    NonAttribute,
} from "sequelize";
import { sequelize } from "../config/db.js";
import type { Conversacion } from "./conversacion.model.js";
import type { User } from "./user.model.js";

export class Mensaje extends Model<
    InferAttributes<Mensaje>,
    InferCreationAttributes<Mensaje>
> {
    declare id: CreationOptional<number>;
    declare conversacion_id: number;
    declare remitente_id: number;
    declare contenido: CreationOptional<string>;
    declare archivo_url: CreationOptional<string | null>;
    declare archivo_nombre: CreationOptional<string | null>;
    declare archivo_tipo: CreationOptional<string | null>;
    declare leido: CreationOptional<boolean>;
    declare createdAt: CreationOptional<Date>;

    declare Conversacion?: NonAttribute<Conversacion>;
    declare Remitente?: NonAttribute<User>;
}

Mensaje.init(
    {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
        conversacion_id: { type: DataTypes.INTEGER, allowNull: false },
        remitente_id: { type: DataTypes.INTEGER, allowNull: false },
        contenido: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
        archivo_url: { type: DataTypes.STRING(500), allowNull: true, defaultValue: null },
        archivo_nombre: { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        archivo_tipo: { type: DataTypes.STRING(80), allowNull: true, defaultValue: null },
        leido: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    },
    {
        sequelize,
        modelName: "Mensaje",
        tableName: "Mensajes",
        timestamps: true,
        updatedAt: false,
    },
);
